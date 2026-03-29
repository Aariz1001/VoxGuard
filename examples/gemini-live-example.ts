/**
 * Example: Using IntentGate with Gemini Live API
 *
 * This shows how to wire the gate into a Gemini Live session
 * so short acknowledgments ("ok", "yeah") don't interrupt the AI,
 * but substantive input ("ok but what about...") does.
 */

import { IntentGate, GeminiLiveAdapter, LLMClassifier } from "../src/index.js";

// ── 1. Set up the Intent Gate ──

const gate = new IntentGate({
  maxWindowMs: 3000,           // Max 3s analysis window
  continuationWindowMs: 1500,  // Wait 1.5s after backchannel token for continuation
  silenceThresholdMs: 700,     // 700ms silence = speech ended
  fallbackIntent: "interrupt", // When uncertain, assume user wants to talk (safer)

  // Optional: LLM classifier for ambiguous cases (via Gemini API directly)
  llmClassifier: new LLMClassifier({
    apiUrl: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    apiKey: process.env.GEMINI_API_KEY!,
    model: "gemini-3.1-flash-lite-preview",
    timeoutMs: 1500,
  }),
});

// ── 2. Set up Gemini Live session ──

// Pseudocode — replace with your actual Gemini setup
// import { GoogleGenAI } from "@google/genai";
// const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
// const session = await ai.live.connect({
//   model: "gemini-3.1-flash-lite-preview",
//   config: { responseModalities: [Modality.AUDIO] },
// });

// Placeholder for the example
const session = {
  send: (data: any) => console.log("[Gemini] Sending:", data),
  connected: true,
};

// ── 3. Create the adapter ──

let audioPlaybackPaused = false;

const adapter = new GeminiLiveAdapter({
  session,
  onPausePlayback: () => {
    audioPlaybackPaused = true;
    console.log("[Playback] ⏸  Paused — analyzing user intent...");
    // In a real app: pause your audio player/speaker output
  },
  onResumePlayback: () => {
    audioPlaybackPaused = false;
    console.log("[Playback] ▶  Resumed — user was just acknowledging");
    // In a real app: resume audio playback
  },
  onStopPlayback: () => {
    audioPlaybackPaused = false;
    console.log("[Playback] ⏹  Stopped — user is taking over");
    // In a real app: stop playback, clear audio buffer
  },
});

gate.setAdapter(adapter);

// ── 4. Listen to gate events for debugging ──

gate.on((event) => {
  switch (event.type) {
    case "speech_start":
      console.log("[Gate] 🎤 User started speaking during AI output");
      break;
    case "partial_transcript":
      console.log(`[Gate] 📝 Transcript: "${event.transcript}"`);
      break;
    case "speech_end":
      console.log("[Gate] 🔇 User stopped speaking");
      break;
    case "classification":
      const r = event.result;
      console.log(
        `[Gate] 🏷  Decision: ${r.intent} (confidence: ${r.confidence.toFixed(2)}, ` +
          `tier: ${r.tier}, latency: ${r.latencyMs}ms)`
      );
      break;
  }
});

// ── 5. Simulate voice interactions ──

async function simulate() {
  console.log("\n=== Scenario 1: Simple acknowledgment ===");
  console.log('User says "ok" while AI is speaking\n');
  gate.onSpeechStart();
  gate.onPartialTranscript("ok");
  // Short pause then speech ends
  await sleep(500);
  gate.onSpeechEnd();
  await sleep(1000);

  console.log("\n=== Scenario 2: Interruption ===");
  console.log('User says "ok but what if we..." while AI is speaking\n');
  gate.onSpeechStart();
  await sleep(200);
  gate.onPartialTranscript("ok");
  await sleep(400);
  gate.onPartialTranscript("ok but");
  await sleep(300);
  gate.onPartialTranscript("ok but what if we");
  await sleep(200);
  gate.onSpeechEnd();
  await sleep(1000);

  console.log("\n=== Scenario 3: Delayed continuation ===");
  console.log('User says "ok" then pauses then "now listen"\n');
  gate.onSpeechStart();
  gate.onPartialTranscript("ok");
  await sleep(800);
  gate.onPartialTranscript("ok now");
  await sleep(300);
  gate.onPartialTranscript("ok now listen");
  gate.onSpeechEnd();
  await sleep(1000);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

simulate().catch(console.error);
