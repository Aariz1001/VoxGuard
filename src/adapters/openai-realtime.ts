import type { ProviderAdapter, ClassificationResult } from "../types.js";

/**
 * Adapter for OpenAI Realtime API.
 *
 * OpenAI's Realtime API uses WebSocket with server-side VAD.
 * When `turn_detection` is configured, the server auto-detects
 * user speech and may interrupt AI audio. This adapter works by:
 *
 * - Client-side: buffering/pausing AI audio playback during analysis
 * - Sending `response.cancel` when interrupt is confirmed
 * - Doing nothing (letting audio resume) for backchannels
 *
 * Usage:
 *   const ws = new WebSocket("wss://api.openai.com/v1/realtime?model=gpt-4o-audio-preview");
 *   const adapter = new OpenAIRealtimeAdapter({ ws });
 *   gate.setAdapter(adapter);
 */

export interface OpenAIRealtimeAdapterConfig {
  /**
   * The WebSocket connection to OpenAI Realtime API.
   */
  ws: WebSocketLike;

  /**
   * Callback to pause local audio playback of AI speech.
   */
  onPausePlayback?: () => void;

  /**
   * Callback to resume local audio playback.
   */
  onResumePlayback?: () => void;

  /**
   * Callback when interrupt is confirmed.
   */
  onStopPlayback?: () => void;
}

/** Minimal WebSocket interface for decoupling */
export interface WebSocketLike {
  send(data: string): void;
  readyState: number;
}

export class OpenAIRealtimeAdapter implements ProviderAdapter {
  private ws: WebSocketLike;
  private config: OpenAIRealtimeAdapterConfig;
  private playbackSuppressed = false;

  constructor(config: OpenAIRealtimeAdapterConfig) {
    this.config = config;
    this.ws = config.ws;
  }

  suppressInterruption(): boolean {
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
    // User was acknowledging — resume AI audio
    this.restoreInterruption();
    this.config.onResumePlayback?.();
  }

  onInterrupt(result: ClassificationResult): void {
    // User wants the floor — cancel the current AI response
    this.restoreInterruption();
    this.config.onStopPlayback?.();

    // Tell OpenAI to cancel the current response
    if (this.ws.readyState === 1) {
      this.ws.send(
        JSON.stringify({
          type: "response.cancel",
        })
      );
    }
  }
}
