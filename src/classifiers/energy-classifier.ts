import type { IntentClassifier, ClassificationContext, ClassificationResult } from "../types.js";

/**
 * Audio energy analyzer — provides prosodic features for intent classification.
 *
 * Backchannels tend to have:
 * - Lower RMS energy (quieter, mumbled)
 * - Flat pitch contour (monotone "mmhmm")
 * - Short duration
 *
 * Interruptions tend to have:
 * - Higher RMS energy (louder, assertive)
 * - Rising pitch (question) or sharp onset
 * - Longer duration with sustained energy
 *
 * This classifier uses RMS energy + zero-crossing rate as lightweight
 * proxies for these features. No ML model needed — just signal processing.
 */

export interface EnergyClassifierConfig {
  /**
   * RMS threshold below which speech is considered "quiet" (backchannel-like).
   * Range: 0-1 (normalized). Default: 0.08
   */
  quietThreshold?: number;

  /**
   * RMS threshold above which speech is considered "loud" (interrupt-like).
   * Range: 0-1 (normalized). Default: 0.15
   */
  loudThreshold?: number;

  /**
   * Zero-crossing rate threshold. Higher ZCR often indicates
   * voiced speech (words) vs. quiet fillers.
   * Default: 0.1
   */
  zcrThreshold?: number;

  /**
   * Minimum samples needed before making an energy-based judgment.
   * Default: 4800 (300ms at 16kHz)
   */
  minSamples?: number;

  /**
   * Expected sample rate of input audio.
   * Default: 16000
   */
  sampleRate?: number;
}

export interface AudioFeatures {
  /** Root Mean Square energy (0-1 normalized) */
  rms: number;
  /** Peak amplitude (0-1) */
  peak: number;
  /** Zero-crossing rate (0-1, fraction of samples that cross zero) */
  zcr: number;
  /** Energy trend: positive = getting louder, negative = fading */
  energySlope: number;
  /** Duration of audio analyzed in ms */
  durationMs: number;
}

export class EnergyClassifier implements IntentClassifier {
  private config: Required<EnergyClassifierConfig>;
  private sampleBuffer: Float32Array[] = [];
  private totalSamples = 0;

  constructor(config?: EnergyClassifierConfig) {
    this.config = {
      quietThreshold: config?.quietThreshold ?? 0.08,
      loudThreshold: config?.loudThreshold ?? 0.15,
      zcrThreshold: config?.zcrThreshold ?? 0.1,
      minSamples: config?.minSamples ?? 4800,
      sampleRate: config?.sampleRate ?? 16000,
    };
  }

  /** Feed audio samples into the buffer for analysis */
  pushAudio(samples: Float32Array) {
    this.sampleBuffer.push(samples);
    this.totalSamples += samples.length;
  }

  /** Reset the audio buffer */
  resetBuffer() {
    this.sampleBuffer = [];
    this.totalSamples = 0;
  }

  /** Extract features from buffered audio */
  extractFeatures(): AudioFeatures | null {
    if (this.totalSamples < this.config.minSamples) {
      return null;
    }

    // Merge buffer into single array
    const merged = new Float32Array(this.totalSamples);
    let offset = 0;
    for (const chunk of this.sampleBuffer) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    return EnergyClassifier.computeFeatures(merged, this.config.sampleRate);
  }

  /** Compute audio features from a sample array */
  static computeFeatures(samples: Float32Array, sampleRate: number): AudioFeatures {
    const len = samples.length;

    // RMS energy
    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < len; i++) {
      const s = samples[i];
      sumSq += s * s;
      const abs = Math.abs(s);
      if (abs > peak) peak = abs;
    }
    const rms = Math.sqrt(sumSq / len);

    // Zero-crossing rate
    let zeroCrossings = 0;
    for (let i = 1; i < len; i++) {
      if ((samples[i] >= 0) !== (samples[i - 1] >= 0)) {
        zeroCrossings++;
      }
    }
    const zcr = zeroCrossings / (len - 1);

    // Energy slope (compare first half vs second half RMS)
    const halfLen = Math.floor(len / 2);
    let sumSqFirst = 0;
    let sumSqSecond = 0;
    for (let i = 0; i < halfLen; i++) {
      sumSqFirst += samples[i] * samples[i];
    }
    for (let i = halfLen; i < len; i++) {
      sumSqSecond += samples[i] * samples[i];
    }
    const rmsFirst = Math.sqrt(sumSqFirst / halfLen);
    const rmsSecond = Math.sqrt(sumSqSecond / (len - halfLen));
    const energySlope = rmsSecond - rmsFirst;

    return {
      rms,
      peak,
      zcr,
      energySlope,
      durationMs: (len / sampleRate) * 1000,
    };
  }

  classify(ctx: ClassificationContext): ClassificationResult {
    const startTime = Date.now();

    const features = this.extractFeatures();

    // Not enough audio data yet
    if (!features) {
      return {
        intent: "uncertain",
        confidence: 0.1,
        transcript: ctx.transcript,
        latencyMs: Date.now() - startTime,
        tier: "rule-based",
      };
    }

    // Quiet + short + flat energy → likely backchannel
    if (
      features.rms < this.config.quietThreshold &&
      features.energySlope <= 0 &&
      features.durationMs < 1500
    ) {
      return {
        intent: "backchannel",
        confidence: 0.75,
        transcript: ctx.transcript,
        latencyMs: Date.now() - startTime,
        tier: "rule-based",
      };
    }

    // Loud + rising energy → likely interrupt
    if (
      features.rms > this.config.loudThreshold ||
      (features.energySlope > 0.02 && features.rms > this.config.quietThreshold)
    ) {
      return {
        intent: "interrupt",
        confidence: 0.8,
        transcript: ctx.transcript,
        latencyMs: Date.now() - startTime,
        tier: "rule-based",
      };
    }

    // High ZCR with moderate energy → more voiced content → interrupt
    if (features.zcr > this.config.zcrThreshold && features.rms > this.config.quietThreshold) {
      return {
        intent: "interrupt",
        confidence: 0.7,
        transcript: ctx.transcript,
        latencyMs: Date.now() - startTime,
        tier: "rule-based",
      };
    }

    return {
      intent: "uncertain",
      confidence: 0.4,
      transcript: ctx.transcript,
      latencyMs: Date.now() - startTime,
      tier: "rule-based",
    };
  }
}
