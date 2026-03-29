import type {
  IntentGateConfig,
  ClassificationResult,
  ClassificationContext,
  ProviderAdapter,
  IntentGateListener,
  IntentGateEvent,
} from "./types.js";
import { RuleBasedClassifier } from "./classifiers/rule-based.js";
import { EnergyClassifier } from "./classifiers/energy-classifier.js";

type GateState = "idle" | "analyzing" | "decided";

const DEFAULTS: Required<
  Pick<
    IntentGateConfig,
    "maxWindowMs" | "continuationWindowMs" | "silenceThresholdMs" | "confidenceThreshold" | "fallbackIntent"
  >
> = {
  maxWindowMs: 3000,
  continuationWindowMs: 1500,
  silenceThresholdMs: 700,
  confidenceThreshold: 0.7,
  fallbackIntent: "interrupt",
};

/**
 * IntentGate — the core component.
 *
 * Sits between VAD (voice activity detection) and the AI provider's
 * interruption handler. When the user starts speaking during AI output:
 *
 * 1. Suppresses the provider's default interruption (if supported)
 * 2. Buffers partial transcripts for up to `maxWindowMs`
 * 3. Runs tiered classifiers:
 *    - Tier 1 (instant): Rule-based token matching
 *    - Tier 2 (~1.5s): Continuation detection (did speech continue past the token?)
 *    - Tier 3 (optional): LLM-based classification for ambiguous cases
 * 4. Calls adapter.onBackchannel() or adapter.onInterrupt()
 *
 * Usage:
 *   const gate = new IntentGate(config);
 *   gate.setAdapter(myGeminiAdapter);
 *   // Feed events from your audio pipeline:
 *   gate.onSpeechStart();
 *   gate.onPartialTranscript("ok");
 *   gate.onPartialTranscript("ok now listen");
 *   gate.onSpeechEnd();
 */
export class IntentGate {
  private config: Required<
    Pick<
      IntentGateConfig,
      "maxWindowMs" | "continuationWindowMs" | "silenceThresholdMs" | "confidenceThreshold" | "fallbackIntent"
    >
  > &
    IntentGateConfig;

  private ruleClassifier: RuleBasedClassifier;
  private energyClassifier?: EnergyClassifier;
  private adapter?: ProviderAdapter;
  private listeners: IntentGateListener[] = [];

  // State
  private state: GateState = "idle";
  private transcript = "";
  private speechStartTime = 0;
  private isSpeaking = false;
  private silenceTimer?: ReturnType<typeof setTimeout>;
  private maxWindowTimer?: ReturnType<typeof setTimeout>;
  private continuationTimer?: ReturnType<typeof setTimeout>;
  private pendingRuleResult?: ClassificationResult;

  constructor(config: IntentGateConfig = {}) {
    this.config = { ...DEFAULTS, ...config };
    this.ruleClassifier = new RuleBasedClassifier({
      extraTokens: config.customBackchannelTokens,
    });
    if (config.energyClassifier instanceof EnergyClassifier) {
      this.energyClassifier = config.energyClassifier;
    }
  }

  /** Attach a provider adapter */
  setAdapter(adapter: ProviderAdapter) {
    this.adapter = adapter;
  }

  /** Subscribe to gate events */
  on(listener: IntentGateListener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  // ─── Input Events (call these from your audio pipeline) ───

  /**
   * Call when VAD detects user speech onset (while AI is speaking).
   */
  onSpeechStart() {
    if (this.state !== "idle") {
      // Already analyzing — ignore duplicate speech starts
      return;
    }

    this.state = "analyzing";
    this.transcript = "";
    this.speechStartTime = Date.now();
    this.isSpeaking = true;
    this.pendingRuleResult = undefined;

    // Suppress provider's default interruption while we analyze
    this.adapter?.suppressInterruption?.();

    // Hard deadline: force a decision after maxWindowMs
    this.maxWindowTimer = setTimeout(() => {
      this.forceDecision();
    }, this.config.maxWindowMs);

    this.emit({ type: "speech_start" });
  }

  /**
   * Call when the ASR/STT provides a partial transcript update.
   */
  onPartialTranscript(transcript: string) {
    if (this.state !== "analyzing") return;

    this.transcript = transcript;
    this.emit({ type: "partial_transcript", transcript });

    // Run rule-based classification on each update
    const ctx = this.buildContext();
    const result = this.ruleClassifier.classify(ctx);

    if (result.intent === "interrupt" && result.confidence >= this.config.confidenceThreshold) {
      // High-confidence interrupt — decide immediately
      this.decide(result);
      return;
    }

    if (result.intent === "backchannel" && result.confidence >= this.config.confidenceThreshold) {
      // High-confidence backchannel — but only if speech has ended
      if (!this.isSpeaking) {
        this.decide(result);
        return;
      }
    }

    // Uncertain or low-confidence backchannel — continue waiting
    // Store the result for the continuation timer
    this.pendingRuleResult = result;

    // If it looks like a backchannel token so far, start/reset the continuation timer
    if (result.intent === "backchannel" || result.intent === "uncertain") {
      this.resetContinuationTimer();
    }
  }

  /**
   * Call when VAD detects the user stopped speaking.
   */
  onSpeechEnd() {
    if (this.state !== "analyzing") return;

    this.isSpeaking = false;
    this.emit({ type: "speech_end" });

    // Clear continuation timer — speech ended, so we can evaluate now
    this.clearContinuationTimer();

    // Re-run rule classifier with isSpeaking=false
    const ctx = this.buildContext();
    const result = this.ruleClassifier.classify(ctx);

    if (result.confidence >= this.config.confidenceThreshold) {
      this.decide(result);
      return;
    }

    // Low confidence — try LLM classifier if available
    if (this.config.llmClassifier) {
      this.runLLMClassifier(ctx);
      return;
    }

    // No LLM — use silence-based heuristic
    this.startSilenceTimer(result);
  }

  /**
   * Feed raw audio chunks for energy-based analysis (optional).
   */
  onAudioChunk(samples: Float32Array, sampleRate: number) {
    if (this.state !== "analyzing") return;
    this.energyClassifier?.pushAudio(samples);
    this.emit({ type: "audio_chunk", samples, sampleRate });
  }

  /**
   * Reset the gate to idle state. Call when AI finishes speaking
   * or a new conversation turn starts.
   */
  reset() {
    this.clearAllTimers();
    this.state = "idle";
    this.transcript = "";
    this.isSpeaking = false;
    this.pendingRuleResult = undefined;
    this.energyClassifier?.resetBuffer();
    this.adapter?.restoreInterruption?.();
  }

  /** Get current gate state */
  getState(): GateState {
    return this.state;
  }

  /** Get accumulated transcript */
  getTranscript(): string {
    return this.transcript;
  }

  // ─── Internal Logic ───

  private buildContext(): ClassificationContext {
    return {
      transcript: this.transcript,
      speechDurationMs: Date.now() - this.speechStartTime,
      isSpeaking: this.isSpeaking,
    };
  }

  private decide(result: ClassificationResult) {
    if (this.state !== "analyzing") return;

    // Apply user profile adjustment if available
    const profile = this.config.userProfile;
    if (profile && result.intent !== "uncertain") {
      const adjustment = profile.getConfidenceAdjustment(this.transcript, result.intent);
      result = { ...result, confidence: Math.min(1, Math.max(0, result.confidence + adjustment)) };
    }

    // Apply energy classifier as a secondary signal
    if (this.energyClassifier && result.intent !== "uncertain") {
      const ctx = this.buildContext();
      const energyResult = this.energyClassifier.classify(ctx);
      if (energyResult.intent !== "uncertain" && energyResult.intent !== result.intent) {
        // Energy disagrees — lower confidence
        result = { ...result, confidence: result.confidence * 0.8 };
      } else if (energyResult.intent === result.intent) {
        // Energy agrees — boost confidence
        result = { ...result, confidence: Math.min(1, result.confidence * 1.1) };
      }
    }

    this.state = "decided";
    this.clearAllTimers();
    this.emit({ type: "classification", result });

    // Record outcome for user profile learning
    if (profile && result.intent !== "uncertain") {
      profile.recordOutcome(this.transcript, result.intent);
    }

    if (result.intent === "backchannel") {
      this.adapter?.restoreInterruption?.();
      this.adapter?.onBackchannel(result);
    } else {
      // "interrupt" or "uncertain" → treat as interrupt (safe default)
      this.adapter?.onInterrupt(result);
    }

    // Auto-reset after decision
    setTimeout(() => this.reset(), 100);
  }

  private forceDecision() {
    if (this.state !== "analyzing") return;

    const ctx = this.buildContext();
    const result = this.ruleClassifier.classify(ctx);

    // Force the fallback intent if still uncertain
    const finalResult: ClassificationResult = {
      intent:
        result.confidence >= this.config.confidenceThreshold
          ? result.intent === "uncertain"
            ? this.config.fallbackIntent
            : result.intent
          : this.config.fallbackIntent,
      confidence: result.confidence,
      transcript: result.transcript,
      latencyMs: Date.now() - this.speechStartTime,
      tier: "timeout",
    };

    this.decide(finalResult);
  }

  private resetContinuationTimer() {
    this.clearContinuationTimer();
    this.continuationTimer = setTimeout(() => {
      // The continuation window expired — if still speaking, it's likely an interrupt
      if (this.state !== "analyzing") return;

      if (this.isSpeaking) {
        const result: ClassificationResult = {
          intent: "interrupt",
          confidence: 0.8,
          transcript: this.transcript,
          latencyMs: Date.now() - this.speechStartTime,
          tier: "continuation",
        };
        this.decide(result);
      }
    }, this.config.continuationWindowMs);
  }

  private startSilenceTimer(pendingResult: ClassificationResult) {
    this.silenceTimer = setTimeout(() => {
      if (this.state !== "analyzing") return;

      // Extended silence after speech ended — go with what we have
      const intent =
        pendingResult.intent === "uncertain" ? this.config.fallbackIntent : pendingResult.intent;

      this.decide({
        ...pendingResult,
        intent,
        latencyMs: Date.now() - this.speechStartTime,
      });
    }, this.config.silenceThresholdMs);
  }

  private async runLLMClassifier(ctx: ClassificationContext) {
    if (!this.config.llmClassifier) return;

    try {
      const result = await this.config.llmClassifier.classify(ctx);

      if (this.state !== "analyzing") return; // Decision already made

      if (result.intent !== "uncertain" && result.confidence >= this.config.confidenceThreshold) {
        this.decide(result);
      } else {
        // LLM also uncertain — use fallback
        this.decide({
          ...result,
          intent: this.config.fallbackIntent,
        });
      }
    } catch {
      // LLM failed — force decision
      this.forceDecision();
    }
  }

  private emit(event: IntentGateEvent) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Don't let listener errors break the gate
      }
    }
  }

  private clearContinuationTimer() {
    if (this.continuationTimer) {
      clearTimeout(this.continuationTimer);
      this.continuationTimer = undefined;
    }
  }

  private clearAllTimers() {
    if (this.maxWindowTimer) clearTimeout(this.maxWindowTimer);
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    this.clearContinuationTimer();
    this.maxWindowTimer = undefined;
    this.silenceTimer = undefined;
  }
}
