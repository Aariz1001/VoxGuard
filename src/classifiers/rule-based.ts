import type { IntentClassifier, ClassificationContext, ClassificationResult } from "../types.js";

/**
 * Default backchannel tokens — short acknowledgment words/phrases
 * that typically don't indicate the user wants the floor.
 */
const DEFAULT_BACKCHANNEL_TOKENS = [
  // English
  "ok", "okay", "k",
  "yeah", "yep", "yup", "yes",
  "no", "nope", "nah",
  "mmhmm", "mm hmm", "mhm", "uh huh", "uhuh",
  "hmm", "hm",
  "right", "right right",
  "sure", "sure sure",
  "got it", "gotcha",
  "cool", "nice", "great", "awesome", "perfect",
  "ah", "oh", "oh ok", "oh okay",
  "i see", "i understand",
  "alright", "all right",
  "thanks", "thank you",
  "true", "exactly", "absolutely",
  "wow",
  "huh",
];

/**
 * Continuation markers — words that, when following a backchannel token,
 * signal the user is taking the floor (not just acknowledging).
 */
const CONTINUATION_MARKERS = [
  "but", "however", "though", "although",
  "now", "so", "well",
  "what", "what if", "what about",
  "how", "how about",
  "can", "could", "would", "should",
  "wait", "hold on", "stop",
  "listen", "hear me",
  "actually", "let me",
  "i think", "i want", "i need", "i have",
  "also", "and",
  "why", "where", "when", "who",
  "tell me", "explain",
  "no no", "no wait",
];

export interface RuleBasedConfig {
  /** Additional backchannel tokens to add to defaults */
  extraTokens?: string[];
  /** Replace all default tokens instead of merging */
  replaceDefaults?: boolean;
  /** Additional continuation markers */
  extraContinuationMarkers?: string[];
}

/**
 * Tier 1: Rule-based classifier.
 *
 * Strategy:
 * 1. Normalize the transcript
 * 2. Check if the entire transcript is a known backchannel token → BACKCHANNEL
 * 3. Check if it starts with a backchannel token + continuation marker → INTERRUPT
 * 4. Check if it starts with a backchannel token but speech is ongoing → UNCERTAIN
 * 5. Otherwise → INTERRUPT (user is saying something substantive)
 */
export class RuleBasedClassifier implements IntentClassifier {
  private tokens: Set<string>;
  private continuationMarkers: string[];

  constructor(config?: RuleBasedConfig) {
    const baseTokens = config?.replaceDefaults ? [] : DEFAULT_BACKCHANNEL_TOKENS;
    const extra = config?.extraTokens ?? [];
    this.tokens = new Set([...baseTokens, ...extra].map((t) => t.toLowerCase().trim()));

    this.continuationMarkers = [
      ...CONTINUATION_MARKERS,
      ...(config?.extraContinuationMarkers ?? []),
    ].map((m) => m.toLowerCase().trim());
  }

  classify(ctx: ClassificationContext): ClassificationResult {
    const startTime = Date.now();
    const raw = ctx.transcript.trim();
    const normalized = raw.toLowerCase().replace(/[.,!?;:]/g, "").trim();

    // Empty transcript — too early to tell
    if (!normalized) {
      return this.result("uncertain", 0.1, raw, startTime, ctx);
    }

    // Exact match: entire transcript is a backchannel token
    if (this.tokens.has(normalized)) {
      if (!ctx.isSpeaking) {
        // Speech is done and it was just a backchannel token
        return this.result("backchannel", 0.95, raw, startTime, ctx);
      }
      // Still speaking — could continue into "ok but..."
      return this.result("uncertain", 0.5, raw, startTime, ctx);
    }

    // Check if it starts with a backchannel token followed by a continuation marker
    const continuationMatch = this.checkContinuation(normalized);
    if (continuationMatch) {
      return this.result("interrupt", 0.9, raw, startTime, ctx);
    }

    // Check if it starts with a backchannel token but has more words
    const startsWithBackchannel = this.startsWithToken(normalized);
    if (startsWithBackchannel) {
      // "ok [something else]" — likely an interrupt
      const remainder = normalized.slice(startsWithBackchannel.length).trim();
      if (remainder.length > 0) {
        return this.result("interrupt", 0.8, raw, startTime, ctx);
      }
    }

    // Doesn't start with any backchannel token — substantive speech
    if (!startsWithBackchannel) {
      return this.result("interrupt", 0.85, raw, startTime, ctx);
    }

    return this.result("uncertain", 0.3, raw, startTime, ctx);
  }

  private checkContinuation(normalized: string): boolean {
    for (const token of this.tokens) {
      if (!normalized.startsWith(token)) continue;

      const after = normalized.slice(token.length).trim();
      if (!after) continue;

      for (const marker of this.continuationMarkers) {
        if (after.startsWith(marker)) return true;
      }
    }
    return false;
  }

  private startsWithToken(normalized: string): string | null {
    // Sort by length descending so "oh ok" matches before "oh"
    const sorted = [...this.tokens].sort((a, b) => b.length - a.length);
    for (const token of sorted) {
      if (normalized === token || normalized.startsWith(token + " ")) {
        return token;
      }
    }
    return null;
  }

  private result(
    intent: ClassificationResult["intent"],
    confidence: number,
    transcript: string,
    startTime: number,
    ctx: ClassificationContext
  ): ClassificationResult {
    return {
      intent,
      confidence,
      transcript,
      latencyMs: Date.now() - startTime,
      tier: "rule-based",
    };
  }
}
