/**
 * Core types for the Speech Intent Gate system.
 *
 * The Intent Gate analyzes the first moments of user speech during an AI's
 * turn to determine whether the user is:
 * - Backchannel: acknowledging ("ok", "mmhmm") → AI should keep talking
 * - Interrupt: taking the floor ("ok but listen") → AI should stop and yield
 */

// --- Classification ---

export type IntentClass = "backchannel" | "interrupt" | "uncertain";

export interface ClassificationResult {
  intent: IntentClass;
  confidence: number; // 0-1
  /** The partial transcript that was analyzed */
  transcript: string;
  /** Time in ms from speech onset to classification */
  latencyMs: number;
  /** Which classifier tier produced this result */
  tier: "rule-based" | "continuation" | "llm" | "timeout";
}

// --- Classifier Interface ---

export interface IntentClassifier {
  classify(ctx: ClassificationContext): Promise<ClassificationResult> | ClassificationResult;
}

export interface ClassificationContext {
  /** Partial transcript accumulated so far */
  transcript: string;
  /** Duration of speech so far in ms */
  speechDurationMs: number;
  /** Whether the user is still speaking */
  isSpeaking: boolean;
  /** Raw audio samples (Float32, mono, 16kHz) if available */
  audioSamples?: Float32Array;
  /** RMS energy of the audio segment */
  rmsEnergy?: number;
}

// --- Gate Configuration ---

export interface IntentGateConfig {
  /**
   * Max time to wait for classification before forcing a decision (ms).
   * Default: 3000
   */
  maxWindowMs?: number;

  /**
   * How long after a backchannel token to wait for continuation (ms).
   * If speech stops within this window, it's a backchannel.
   * Default: 1500
   */
  continuationWindowMs?: number;

  /**
   * Silence duration to consider speech ended (ms).
   * Default: 700
   */
  silenceThresholdMs?: number;

  /**
   * Confidence threshold below which we escalate to next classifier tier.
   * Default: 0.7
   */
  confidenceThreshold?: number;

  /**
   * Default action when classification times out or is uncertain.
   * "interrupt" is safer (avoids ignoring the user).
   * Default: "interrupt"
   */
  fallbackIntent?: "backchannel" | "interrupt";

  /**
   * Custom rule-based backchannel tokens.
   * Merged with built-in defaults.
   */
  customBackchannelTokens?: string[];

  /**
   * Optional LLM classifier for ambiguous cases (tier 3).
   * If not provided, falls back to rule-based + continuation only.
   */
  llmClassifier?: IntentClassifier;

  /**
   * Optional energy-based classifier that uses audio features.
   * Provides an additional signal alongside rule-based classification.
   */
  energyClassifier?: IntentClassifier;

  /**
   * Enable per-user adaptive profiles.
   * When set, the gate adjusts confidence based on the user's history.
   */
  userProfile?: {
    /** Import from user-profile.ts */
    getConfidenceAdjustment(transcript: string, intent: "backchannel" | "interrupt"): number;
    recordOutcome(transcript: string, intent: "backchannel" | "interrupt"): void;
  };
}

// --- Events ---

export type IntentGateEvent =
  | { type: "speech_start" }
  | { type: "partial_transcript"; transcript: string }
  | { type: "speech_end" }
  | { type: "audio_chunk"; samples: Float32Array; sampleRate: number }
  | { type: "classification"; result: ClassificationResult };

export type IntentGateListener = (event: IntentGateEvent) => void;

// --- Provider Adapter ---

export interface ProviderAdapter {
  /**
   * Called when the gate decides the user is backchannel-ing.
   * The adapter should tell the provider to continue/resume AI speech.
   */
  onBackchannel(result: ClassificationResult): void;

  /**
   * Called when the gate decides the user is interrupting.
   * The adapter should tell the provider to stop AI speech and yield.
   */
  onInterrupt(result: ClassificationResult): void;

  /**
   * Hook to suppress the provider's default interruption behavior
   * while the gate is analyzing. Return true if suppression is supported.
   */
  suppressInterruption?(): boolean;

  /**
   * Hook to restore the provider's default interruption behavior.
   */
  restoreInterruption?(): void;
}
