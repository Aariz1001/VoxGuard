import type { ClassificationResult } from "./types.js";

/**
 * Per-user adaptive profile — learns which tokens a specific user
 * uses as backchannels vs. turn-takes over time.
 *
 * Some users say "ok" as a backchannel, others use it to start sentences.
 * This tracks per-token statistics and adjusts confidence accordingly.
 *
 * Usage:
 *   const profile = new UserProfile("user-123");
 *   // After each gate decision, feed back the result:
 *   profile.recordOutcome("ok", "backchannel");
 *   profile.recordOutcome("ok but", "interrupt");
 *   // Later, query the profile to adjust confidence:
 *   const adjustment = profile.getConfidenceAdjustment("ok", "backchannel");
 */

interface TokenStats {
  backchannelCount: number;
  interruptCount: number;
  totalCount: number;
}

export interface UserProfileData {
  userId: string;
  tokenStats: Record<string, TokenStats>;
  /** Total interactions tracked */
  totalInteractions: number;
  createdAt: number;
  updatedAt: number;
}

export class UserProfile {
  private data: UserProfileData;

  constructor(userId: string, existingData?: UserProfileData) {
    this.data = existingData ?? {
      userId,
      tokenStats: {},
      totalInteractions: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  }

  /** Record the outcome of a classification for a given token */
  recordOutcome(
    transcript: string,
    intent: "backchannel" | "interrupt",
    result?: ClassificationResult
  ) {
    const token = this.normalizeToken(transcript);
    if (!token) return;

    if (!this.data.tokenStats[token]) {
      this.data.tokenStats[token] = {
        backchannelCount: 0,
        interruptCount: 0,
        totalCount: 0,
      };
    }

    const stats = this.data.tokenStats[token];
    stats.totalCount++;
    if (intent === "backchannel") {
      stats.backchannelCount++;
    } else {
      stats.interruptCount++;
    }

    this.data.totalInteractions++;
    this.data.updatedAt = Date.now();
  }

  /**
   * Get a confidence adjustment for a token+intent pair.
   *
   * Returns a value between -0.3 and +0.3 that should be added to
   * the base classifier's confidence.
   *
   * Positive = user history supports this classification.
   * Negative = user history contradicts this classification.
   */
  getConfidenceAdjustment(transcript: string, proposedIntent: "backchannel" | "interrupt"): number {
    const token = this.normalizeToken(transcript);
    if (!token) return 0;

    const stats = this.data.tokenStats[token];
    if (!stats || stats.totalCount < 3) {
      // Not enough data to adjust
      return 0;
    }

    const backchannelRate = stats.backchannelCount / stats.totalCount;
    const interruptRate = stats.interruptCount / stats.totalCount;

    if (proposedIntent === "backchannel") {
      // If this user usually uses this token as a backchannel, boost confidence
      // If they usually use it to interrupt, reduce confidence
      return (backchannelRate - 0.5) * 0.6; // Maps 0-1 to -0.3..+0.3
    } else {
      return (interruptRate - 0.5) * 0.6;
    }
  }

  /** Check if user has a strong preference for a token */
  getTokenTendency(transcript: string): "backchannel" | "interrupt" | "neutral" {
    const token = this.normalizeToken(transcript);
    if (!token) return "neutral";

    const stats = this.data.tokenStats[token];
    if (!stats || stats.totalCount < 5) return "neutral";

    const backchannelRate = stats.backchannelCount / stats.totalCount;
    if (backchannelRate > 0.75) return "backchannel";
    if (backchannelRate < 0.25) return "interrupt";
    return "neutral";
  }

  /** Export profile data for persistence (JSON-serializable) */
  export(): UserProfileData {
    return structuredClone(this.data);
  }

  /** Get stats summary */
  getSummary(): { userId: string; totalInteractions: number; trackedTokens: number } {
    return {
      userId: this.data.userId,
      totalInteractions: this.data.totalInteractions,
      trackedTokens: Object.keys(this.data.tokenStats).length,
    };
  }

  /** Get detailed stats for a specific token */
  getTokenStats(transcript: string): TokenStats | null {
    const token = this.normalizeToken(transcript);
    if (!token) return null;
    return this.data.tokenStats[token] ?? null;
  }

  private normalizeToken(transcript: string): string {
    return transcript.toLowerCase().replace(/[.,!?;:]/g, "").trim();
  }
}

/**
 * In-memory store for multiple user profiles.
 * For production, back this with a database or KV store.
 */
export class UserProfileStore {
  private profiles = new Map<string, UserProfile>();

  get(userId: string): UserProfile {
    let profile = this.profiles.get(userId);
    if (!profile) {
      profile = new UserProfile(userId);
      this.profiles.set(userId, profile);
    }
    return profile;
  }

  load(userId: string, data: UserProfileData): UserProfile {
    const profile = new UserProfile(userId, data);
    this.profiles.set(userId, profile);
    return profile;
  }

  has(userId: string): boolean {
    return this.profiles.has(userId);
  }

  /** Export all profiles for persistence */
  exportAll(): Record<string, UserProfileData> {
    const result: Record<string, UserProfileData> = {};
    for (const [id, profile] of this.profiles) {
      result[id] = profile.export();
    }
    return result;
  }
}
