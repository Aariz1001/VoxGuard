import type { ProviderAdapter, ClassificationResult } from "../types.js";

/**
 * Adapter for Google Gemini Live API.
 *
 * Gemini Live API uses a WebSocket-based bidi streaming connection.
 * When the user speaks during AI output, Gemini triggers server-side
 * interruption by default. This adapter manages that behavior.
 *
 * Key integration points:
 * - On speech start: The IntentGate suppresses forwarding the interruption
 * - On backchannel: Resume/continue audio playback
 * - On interrupt: Send the buffered user audio and let Gemini handle the turn
 *
 * Usage with @google/generative-ai:
 *
 *   import { GoogleGenAI, Modality } from "@google/genai";
 *
 *   const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
 *   const session = await ai.live.connect({ model: "gemini-2.5-flash" });
 *   const adapter = new GeminiLiveAdapter({ session });
 *   gate.setAdapter(adapter);
 */

export interface GeminiLiveAdapterConfig {
  /**
   * The Gemini Live session object.
   * This should be the session from `ai.live.connect(...)`.
   */
  session: GeminiLiveSession;

  /**
   * Callback to pause local audio playback of AI speech.
   * Called when we need to evaluate — momentarily holds output.
   */
  onPausePlayback?: () => void;

  /**
   * Callback to resume local audio playback of AI speech.
   * Called when backchannel is detected — AI should keep going.
   */
  onResumePlayback?: () => void;

  /**
   * Callback when interrupt is confirmed — stop playback and let user speak.
   */
  onStopPlayback?: () => void;
}

/**
 * Minimal interface for a Gemini Live session.
 * Keeps the adapter decoupled from the specific SDK version.
 */
export interface GeminiLiveSession {
  send(data: { text?: string; audio?: { data: string; mimeType: string } }): void;
  /** Whether the session is currently active */
  readonly connected?: boolean;
}

export class GeminiLiveAdapter implements ProviderAdapter {
  private session: GeminiLiveSession;
  private config: GeminiLiveAdapterConfig;
  private playbackSuppressed = false;

  constructor(config: GeminiLiveAdapterConfig) {
    this.config = config;
    this.session = config.session;
  }

  suppressInterruption(): boolean {
    // Pause local playback while analyzing intent
    // Gemini server doesn't know about our gate, so we manage client-side
    if (!this.playbackSuppressed) {
      this.playbackSuppressed = true;
      this.config.onPausePlayback?.();
    }
    return true;
  }

  restoreInterruption(): void {
    if (this.playbackSuppressed) {
      this.playbackSuppressed = false;
    }
  }

  onBackchannel(result: ClassificationResult): void {
    // User was just acknowledging — resume AI audio playback
    this.restoreInterruption();
    this.config.onResumePlayback?.();
  }

  onInterrupt(result: ClassificationResult): void {
    // User wants the floor — stop playback
    this.config.onStopPlayback?.();
    this.restoreInterruption();
  }
}
