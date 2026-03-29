/**
 * Example: Using IntentGate with a generic provider via callbacks
 */

import { IntentGate, GenericAdapter } from "../src/index.js";

const gate = new IntentGate({
  maxWindowMs: 3000,
  continuationWindowMs: 1200,
  fallbackIntent: "interrupt",
});

const adapter = new GenericAdapter({
  onBackchannel: (result) => {
    console.log(`[Generic] BACKCHANNEL — resume AI speech (confidence: ${result.confidence})`);
    // Your logic: resume audio playback, continue generating, etc.
  },
  onInterrupt: (result) => {
    console.log(`[Generic] INTERRUPT — yield to user (confidence: ${result.confidence})`);
    // Your logic: stop playback, cancel generation, start listening
  },
  onSuppressInterruption: () => {
    console.log("[Generic] Suppressing default interruption while analyzing...");
    return true;
  },
  onRestoreInterruption: () => {
    console.log("[Generic] Restored default interruption behavior");
  },
});

gate.setAdapter(adapter);

// Wire this into your VAD/ASR pipeline:
// yourVAD.on("speech_start", () => gate.onSpeechStart());
// yourASR.on("partial", (text) => gate.onPartialTranscript(text));
// yourVAD.on("speech_end", () => gate.onSpeechEnd());
