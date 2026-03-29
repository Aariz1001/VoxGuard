import type { ProviderAdapter, ClassificationResult } from "../types.js";

/**
 * Generic adapter for any voice AI provider.
 *
 * Works with any system by providing callback hooks.
 * Use this when integrating with:
 * - Custom WebSocket voice servers
 * - LiveKit, Daily, Agora, etc.
 * - Local voice pipelines
 * - Any provider not covered by specific adapters
 *
 * Usage:
 *   const adapter = new GenericAdapter({
 *     onBackchannel: (result) => { resumeAIAudio(); },
 *     onInterrupt: (result) => { stopAIAudio(); sendUserAudioToModel(); },
 *   });
 *   gate.setAdapter(adapter);
 */

export interface GenericAdapterConfig {
  onBackchannel: (result: ClassificationResult) => void;
  onInterrupt: (result: ClassificationResult) => void;
  onSuppressInterruption?: () => boolean;
  onRestoreInterruption?: () => void;
}

export class GenericAdapter implements ProviderAdapter {
  private config: GenericAdapterConfig;

  constructor(config: GenericAdapterConfig) {
    this.config = config;
  }

  suppressInterruption(): boolean {
    return this.config.onSuppressInterruption?.() ?? true;
  }

  restoreInterruption(): void {
    this.config.onRestoreInterruption?.();
  }

  onBackchannel(result: ClassificationResult): void {
    this.config.onBackchannel(result);
  }

  onInterrupt(result: ClassificationResult): void {
    this.config.onInterrupt(result);
  }
}
