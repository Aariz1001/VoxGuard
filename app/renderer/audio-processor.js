/**
 * AudioWorklet processor that extracts PCM audio chunks from the mic.
 * Runs in the audio rendering thread — must be plain JS (no TS imports).
 * Collects samples and posts them to the main thread every ~100ms.
 */
class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = [];
    this._sampleCount = 0;
    // At 16kHz, 1600 samples ≈ 100ms
    this._chunkSize = 1600;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;

    const channel = input[0];
    for (let i = 0; i < channel.length; i++) {
      this._buffer.push(channel[i]);
      this._sampleCount++;
    }

    if (this._sampleCount >= this._chunkSize) {
      const audio = new Float32Array(this._buffer);
      this.port.postMessage({ audio });
      this._buffer = [];
      this._sampleCount = 0;
    }

    return true;
  }
}

registerProcessor("pcm-processor", PCMProcessor);
