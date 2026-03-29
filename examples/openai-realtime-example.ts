/**
 * Example: Using IntentGate with OpenAI Realtime API
 */

import { IntentGate, OpenAIRealtimeAdapter } from "../src/index.js";

// ── 1. Set up the Intent Gate ──

const gate = new IntentGate({
  maxWindowMs: 3000,
  continuationWindowMs: 1500,
  fallbackIntent: "interrupt",
});

// ── 2. Connect to OpenAI Realtime (pseudocode) ──

// const ws = new WebSocket(
//   "wss://api.openai.com/v1/realtime?model=gpt-4o-audio-preview",
//   { headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` } }
// );

// Placeholder for the example
const ws = {
  send: (data: string) => console.log("[OpenAI WS] Sending:", data),
  readyState: 1,
};

// ── 3. Create the adapter ──

const adapter = new OpenAIRealtimeAdapter({
  ws,
  onPausePlayback: () => console.log("[Playback] Paused"),
  onResumePlayback: () => console.log("[Playback] Resumed"),
  onStopPlayback: () => console.log("[Playback] Stopped"),
});

gate.setAdapter(adapter);

// ── 4. Wire up VAD + ASR events ──
// In a real app, you'd hook into the realtime API's events:
//
// ws.on("message", (msg) => {
//   const event = JSON.parse(msg);
//
//   if (event.type === "input_audio_buffer.speech_started") {
//     gate.onSpeechStart();
//   }
//
//   if (event.type === "input_audio_buffer.speech_stopped") {
//     gate.onSpeechEnd();
//   }
//
//   // For partial transcripts, use a separate Whisper stream or
//   // the realtime API's transcript events
//   if (event.type === "conversation.item.input_audio_transcription.completed") {
//     gate.onPartialTranscript(event.transcript);
//   }
// });

gate.on((event) => {
  if (event.type === "classification") {
    console.log(`[Gate] Decision: ${event.result.intent} (${event.result.tier})`);
  }
});

// Simulate
gate.onSpeechStart();
gate.onPartialTranscript("yeah");
setTimeout(() => {
  gate.onSpeechEnd();
}, 500);
