<p align="center">
  <img src="assets/logo.png" alt="VoxGuard" width="180" />
</p>

<h1 align="center">VoxGuard</h1>

<p align="center">
  <strong>Real-time voice intent classification for live AI systems</strong><br/>
  Distinguishes backchannels from interruptions in &lt;200ms
</p>

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.8-blue?logo=typescript&logoColor=white" />
  <img alt="Electron" src="https://img.shields.io/badge/Electron-35-9feaf9?logo=electron&logoColor=black" />
  <img alt="Gemini Live" src="https://img.shields.io/badge/Gemini_3.1_Flash-Live_API-4285f4?logo=google&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/License-MIT-green" />
</p>

---

## The Problem

When an AI assistant is speaking and the user says something, it could mean:

| Signal | Example | Correct Action |
|--------|---------|----------------|
| **Backchannel** | _"uh-huh"_, _"ok"_, _"right"_ | AI keeps talking |
| **Interrupt** | _"ok wait, actually..."_ | AI stops and listens |

Current systems either ignore user speech entirely or **stop on any sound** — breaking conversational flow. VoxGuard solves this with a sub-200ms tiered classification pipeline.

## How It Works

```
Mic Audio ──► Streaming ASR ──► VoxGuard Engine ──► Classification
                                     │
                          ┌──────────┼──────────┐
                          ▼          ▼          ▼
                     Rule-Based  Continuation  LLM Fallback
                     (50+ tokens) (timing+energy) (Gemini 2.5)
                          │          │          │
                          └──────────┼──────────┘
                                     ▼
                              Final Decision
                         backchannel │ interrupt
```

### Classification Tiers

1. **Rule-Based** (~5ms) — Matches against 50+ backchannel tokens across 10 languages
2. **Continuation Timing** (~1.5s) — Detects if user continues speaking past the initial utterance
3. **Energy Analysis** — RMS, peak amplitude, zero-crossing rate, energy slope
4. **LLM Fallback** — Sends ambiguous cases to Gemini 2.5 Flash Lite for contextual classification
5. **Timeout** — Defaults to backchannel after 3s max window if still uncertain

## Features

- **Tiered classification** — Fast path for obvious cases, LLM for ambiguous ones
- **Energy classifier** — Acoustic features (RMS, ZCR, slope) distinguish mumbled acknowledgments from forceful interruptions
- **Per-user adaptive profiles** — Learns individual speech patterns over time
- **Multilingual** — Backchannel tokens for English, Spanish, French, German, Japanese, Korean, Mandarin, Hindi, Arabic, Portuguese
- **Provider-agnostic** — Works with Gemini Live, OpenAI Realtime, or any WebSocket-based voice API
- **Streaming ASR adapters** — Deepgram, AssemblyAI, Web Speech API, Whisper
- **Gemini Live integration** — Server-side VAD, built-in transcription, interruption detection
- **Electron demo app** — Full dark-themed UI with real-time visualizer

## Project Structure

```
VoxGuard/
├── src/                          # Core classification engine
│   ├── intent-gate.ts            # Main state machine (idle → analyzing → decided)
│   ├── types.ts                  # Type definitions & interfaces
│   ├── classifiers/
│   │   ├── rule-based.ts         # Token matching (50+ backchannel patterns)
│   │   ├── energy-classifier.ts  # Acoustic feature analysis
│   │   └── llm-classifier.ts     # LLM fallback via OpenAI-compatible API
│   ├── user-profile.ts           # Per-user adaptive profiles
│   ├── languages/
│   │   └── tokens.ts             # Multilingual backchannel tokens (10 languages)
│   ├── asr/
│   │   └── streaming-asr.ts      # ASR adapters (Deepgram, AssemblyAI, etc.)
│   └── adapters/
│       ├── gemini-live.ts        # Gemini Live API adapter
│       ├── openai-realtime.ts    # OpenAI Realtime API adapter
│       └── generic.ts            # Generic WebSocket adapter
├── app/                          # Electron demo application
│   ├── src/main.ts               # Main process — Gemini Live + IntentGate
│   ├── preload.cjs               # Context bridge (IPC)
│   └── renderer/
│       ├── index.html            # Dark glassmorphism UI
│       ├── styles.css            # Full dark theme
│       ├── app.ts                # Renderer — mic, visualizer, playback
│       └── audio-processor.js    # AudioWorklet PCM processor
├── assets/
│   └── logo.png                  # VoxGuard logo (generated with gpt-image-1)
├── examples/
│   ├── gemini-live-example.ts    # Gemini Live API integration example
│   ├── openai-realtime-example.ts
│   └── generic-example.ts
└── scripts/
    └── gen-logo.py               # Logo generation script (OpenRouter API)
```

## Quick Start

### Prerequisites

- Node.js 20+
- A [Gemini API key](https://aistudio.google.com/apikey)

### Setup

```bash
# Clone the repo
git clone https://github.com/Aariz1001/VoxGuard.git
cd VoxGuard

# Install dependencies
npm install
cd app && npm install && cd ..

# Configure API key
cp .env.example .env
# Edit .env and add your GEMINI_API_KEY
```

### Run the Electron App

```bash
cd app
npm start
```

This will:
1. Build the core VoxGuard engine
2. Build the Electron app (TypeScript → JS)
3. Launch the VoxGuard window

### Use as a Library

```typescript
import { IntentGate } from "voxguard-core";
import { EnergyClassifier } from "voxguard-core/classifiers/energy-classifier";

const gate = new IntentGate({
  maxWindowMs: 3000,
  continuationWindowMs: 1500,
  silenceThresholdMs: 700,
  confidenceThreshold: 0.7,
  energyClassifier: new EnergyClassifier(),
});

// Listen for classification results
gate.on((event) => {
  if (event.type === "classification") {
    console.log(event.result.intent);    // "backchannel" or "interrupt"
    console.log(event.result.confidence); // 0.0 - 1.0
    console.log(event.result.tier);       // "rule-based", "continuation", "llm", "timeout"
    console.log(event.result.latencyMs);  // classification time
  }
});

// Feed speech events from your ASR
gate.onSpeechStart();
gate.onPartialTranscript("uh huh");
gate.onSpeechEnd();

// Feed audio for energy analysis
gate.onAudioChunk(float32Samples, 16000);
```

## Electron App

The demo app connects to **Gemini 3.1 Flash Live** for real-time voice conversation with VoxGuard classification running in parallel.

### App Features

- **Real-time circular visualizer** — Frequency bars change color based on intent classification
- **Server-side VAD** — Gemini's voice activity detection drives the classification gate
- **Built-in transcription** — Gemini transcribes both user and AI speech (no Web Speech API dependency)
- **Interruption handling** — Gemini's `interrupted` signal clears the AI audio queue instantly
- **Settings panel** — Tune voice, timing windows, confidence threshold, LLM toggle, system instruction
- **Dark glassmorphism UI** — Custom dark theme with intent-colored accents

### Color Scheme

| State | Color | Hex |
|-------|-------|-----|
| Accent / Analyzing | Indigo | `#6366f1` |
| Backchannel | Emerald | `#10b981` |
| Interrupt | Crimson | `#f43f5e` |
| Uncertain | Amber | `#f59e0b` |

## Configuration

### IntentGate Options

| Option | Default | Description |
|--------|---------|-------------|
| `maxWindowMs` | `3000` | Maximum analysis window before timeout |
| `continuationWindowMs` | `1500` | Time to wait for user to continue speaking |
| `silenceThresholdMs` | `700` | Silence duration to trigger end-of-speech |
| `confidenceThreshold` | `0.7` | Minimum confidence for rule-based classification |
| `energyClassifier` | — | Optional energy-based acoustic classifier |
| `llmClassifier` | — | Optional LLM fallback for ambiguous cases |
| `userProfile` | — | Optional per-user adaptive profile |

### Gemini Live Session Options

| Option | Default | Description |
|--------|---------|-------------|
| `model` | `gemini-live-3.1-flash-preview` | Live API model |
| `voice` | `Aoede` | AI voice (Aoede, Charon, Fenrir, Kore, Puck) |
| `useGeminiTranscription` | `true` | Use server-side input/output transcription |
| `enableAffectiveDialog` | `false` | Enable emotional dialog adaptation |
| `useLLM` | `true` | Enable LLM fallback classifier |

## Tech Stack

- **Core Engine**: TypeScript, ESM
- **Electron App**: TypeScript, Electron 35, `@google/genai` SDK
- **AI Models**: Gemini 3.1 Flash Live (voice), Gemini 3.1 Flash Lite Preview(classification)
- **Audio**: Web Audio API, AudioWorklet, PCM16 @ 16kHz (input) / 24kHz (output)
- **Logo**: Generated with `gpt5-image` via OpenRouter API

## License

MIT

## The Solution

**IntentGate** sits between your VAD/ASR pipeline and the AI provider's interruption handler. It analyzes the first moments of detected speech using a tiered classification strategy:

```
User speaks during AI output
         │
         ▼
┌─────────────────┐
│  Tier 1: Rules  │  Instant — pattern match on known backchannel tokens
│  (0ms)          │  "ok" alone → likely backchannel
│                 │  "ok but..." → interrupt
└────────┬────────┘
         │ uncertain?
         ▼
┌─────────────────┐
│ Tier 2: Timing  │  ~1.5s — does speech continue past the token?
│ (continuation)  │  Speech stops → backchannel
│                 │  Speech continues → interrupt
└────────┬────────┘
         │ still uncertain?
         ▼
┌─────────────────┐
│ Tier 3: LLM     │  ~1-2s — fast model classifies the partial transcript
│ (optional)      │  Uses any OpenAI-compatible API
└────────┬────────┘
         │ timeout?
         ▼
┌─────────────────┐
│ Fallback        │  Default: treat as interrupt (safer — don't ignore the user)
│ (configurable)  │
└─────────────────┘
```

## Installation

```bash
npm install ai-live-input-intent
```

## Quick Start

```typescript
import { IntentGate, GenericAdapter } from "ai-live-input-intent";

const gate = new IntentGate({
  maxWindowMs: 3000,           // Max analysis window
  continuationWindowMs: 1500,  // Wait after backchannel token
  fallbackIntent: "interrupt", // Safe default
});

const adapter = new GenericAdapter({
  onBackchannel: (result) => {
    // User said "ok" / "yeah" / "mmhmm" — keep AI talking
    resumeAIAudio();
  },
  onInterrupt: (result) => {
    // User said "ok but listen" / "wait" — yield the floor
    stopAIAudio();
    startListening();
  },
});

gate.setAdapter(adapter);

// Wire into your audio pipeline
yourVAD.on("speech_start", () => gate.onSpeechStart());
yourASR.on("partial", (text) => gate.onPartialTranscript(text));
yourVAD.on("speech_end", () => gate.onSpeechEnd());
```

## Provider Adapters

### Gemini Live API

```typescript
import { IntentGate, GeminiLiveAdapter } from "ai-live-input-intent";

const gate = new IntentGate();
const adapter = new GeminiLiveAdapter({
  session, // from ai.live.connect(...)
  onPausePlayback:  () => audioPlayer.pause(),
  onResumePlayback: () => audioPlayer.resume(),
  onStopPlayback:   () => audioPlayer.stop(),
});
gate.setAdapter(adapter);
```

### OpenAI Realtime API

```typescript
import { IntentGate, OpenAIRealtimeAdapter } from "ai-live-input-intent";

const gate = new IntentGate();
const adapter = new OpenAIRealtimeAdapter({
  ws, // WebSocket to OpenAI Realtime
  onPausePlayback:  () => audioPlayer.pause(),
  onResumePlayback: () => audioPlayer.resume(),
  onStopPlayback:   () => audioPlayer.stop(),
});
gate.setAdapter(adapter);

// The adapter automatically sends `response.cancel` on interrupt
```

### Generic (any provider)

```typescript
import { IntentGate, GenericAdapter } from "ai-live-input-intent";

const adapter = new GenericAdapter({
  onBackchannel: (result) => { /* resume AI */ },
  onInterrupt:   (result) => { /* stop AI, yield */ },
});
```

## LLM Classifier (Optional Tier 3)

For ambiguous cases, add an LLM classifier that uses any OpenAI-compatible API:

```typescript
import { IntentGate, LLMClassifier } from "ai-live-input-intent";

const gate = new IntentGate({
  llmClassifier: new LLMClassifier({
    // Gemini API directly (recommended for Gemini Live setups)
    apiUrl: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    apiKey: process.env.GEMINI_API_KEY,
    model: "gemini-2.5-flash-lite",
    timeoutMs: 1500,

    // Or use OpenRouter for non-Gemini models:
    // apiUrl: "https://openrouter.ai/api/v1/chat/completions",
    // apiKey: process.env.OPENROUTER_API_KEY,
    // model: "openai/gpt-4.1-mini",
  }),
});
```

## Audio Energy Analysis

Add prosodic features as a secondary signal. Backchannels tend to be quiet and flat;
interruptions are louder with rising energy:

```typescript
import { IntentGate, EnergyClassifier } from "ai-live-input-intent";

const energy = new EnergyClassifier({
  quietThreshold: 0.08,  // Below this RMS → backchannel-like
  loudThreshold: 0.15,   // Above this → interrupt-like
  sampleRate: 16000,
});

const gate = new IntentGate({ energyClassifier: energy });

// Feed audio chunks from your mic/stream:
gate.onAudioChunk(float32Samples, 16000);
```

You can also use it standalone to extract features:

```typescript
const features = EnergyClassifier.computeFeatures(samples, 16000);
// { rms, peak, zcr, energySlope, durationMs }
```

## Per-User Adaptation

Track per-user backchannel patterns. Some users say "ok" as acknowledgment,
others use it to start sentences:

```typescript
import { IntentGate, UserProfile, UserProfileStore } from "ai-live-input-intent";

const store = new UserProfileStore();
const profile = store.get("user-123");

const gate = new IntentGate({
  userProfile: profile,
});

// The gate automatically records outcomes and adjusts future confidence.
// After a few interactions, it learns that this user's "ok" is usually a backchannel.

// Export/import profiles for persistence:
const data = profile.export(); // JSON-serializable
const restored = new UserProfile("user-123", data);
```

## Streaming ASR Integration

Built-in adapters for popular ASR services — just pass your WebSocket and the gate:

### Deepgram

```typescript
import { IntentGate, connectDeepgramASR } from "ai-live-input-intent";

const gate = new IntentGate();
const cleanup = connectDeepgramASR({
  ws: deepgramWebSocket,
  gate,
  handleVAD: true, // Auto-detect speech start/end from transcripts
});
```

### AssemblyAI

```typescript
import { connectAssemblyAIASR } from "ai-live-input-intent";
connectAssemblyAIASR({ ws: assemblyAIWebSocket, gate });
```

### Web Speech API (Browser)

```typescript
import { connectWebSpeechASR } from "ai-live-input-intent";
const recognition = new webkitSpeechRecognition();
connectWebSpeechASR({ recognition, gate });
```

### Whisper Streaming

```typescript
import { connectWhisperStream } from "ai-live-input-intent";
connectWhisperStream({
  gate,
  onTranscript: (cb) => whisper.on("transcript", cb),
  onSpeechStart: (cb) => vad.on("start", cb),
  onSpeechEnd: (cb) => vad.on("end", cb),
});
```

## Multilingual Support

Built-in backchannel tokens for 10 languages. Tokens are merged with the English defaults:

```typescript
import { IntentGate, getMultilingualTokens, ARABIC, URDU } from "ai-live-input-intent";

// Specific languages
const { tokens, continuationMarkers } = getMultilingualTokens(["ar", "ur", "hi"]);
const gate = new IntentGate({
  customBackchannelTokens: tokens,
});

// Or use a specific language's token set directly
console.log(ARABIC.tokens);  // ["اوكي", "تمام", "ماشي", ...]
console.log(URDU.tokens);    // ["جی", "جی ہاں", "ٹھیک ہے", ...]
```

**Supported languages:** Arabic, Spanish, French, German, Japanese, Korean, Hindi, Chinese (Mandarin), Portuguese, Urdu

## Configuration

```typescript
interface IntentGateConfig {
  maxWindowMs?: number;          // Max analysis time (default: 3000)
  continuationWindowMs?: number; // Post-token wait (default: 1500)
  silenceThresholdMs?: number;   // Silence = speech ended (default: 700)
  confidenceThreshold?: number;  // Min confidence to decide (default: 0.7)
  fallbackIntent?: string;       // "interrupt" | "backchannel" (default: "interrupt")
  customBackchannelTokens?: string[]; // Extra tokens merged with defaults
  llmClassifier?: IntentClassifier;   // Optional Tier 3 classifier
}
```

## Events

```typescript
gate.on((event) => {
  switch (event.type) {
    case "speech_start":       // User started speaking
    case "partial_transcript": // New transcript available
    case "speech_end":         // User stopped speaking
    case "classification":     // Decision made
      console.log(event.result.intent);     // "backchannel" | "interrupt"
      console.log(event.result.confidence); // 0-1
      console.log(event.result.tier);       // "rule-based" | "continuation" | "llm" | "timeout"
      console.log(event.result.latencyMs);  // Time to decision
  }
});
```

## How It Works

The key insight is that **most backchannels are short and predictable**:

| User says | Duration | Intent | How detected |
|-----------|----------|--------|--------------|
| "ok" | ~0.5s | backchannel | Rule match + speech ends |
| "mmhmm" | ~0.8s | backchannel | Rule match + speech ends |
| "ok but listen" | ~1.5s | interrupt | Rule match detects "but" continuation |
| "ok now what if..." | ~2s | interrupt | Continuation detected after "ok" |
| "wait hold on" | ~1s | interrupt | No backchannel token → immediate interrupt |
| "right right right" | ~1.2s | backchannel | Rule match + speech ends |
| "ok... [2s pause] ...actually" | ~3s | interrupt | Continuation after long pause |

The tiered approach means **most decisions happen in <500ms** (Tier 1 rule matching), with the continuation timer and LLM as fallbacks for edge cases.

## Architecture

```
┌──────────────┐     ┌──────────────────────┐     ┌──────────────────┐
│  Your Audio  │────▶│     IntentGate       │────▶│ Provider Adapter │
│  Pipeline    │     │                      │     │ (Gemini/OpenAI/  │
│              │     │ ┌──────────────────┐ │     │  Generic)        │
│  ASR Adapters│     │ │ Tier 1: Rules    │ │     │                  │
│  ┌─────────┐ │     │ ├──────────────────┤ │     │ onBackchannel()  │
│  │Deepgram │ │     │ │ Tier 1b: Energy  │ │     │ onInterrupt()    │
│  │Assembly │ │     │ ├──────────────────┤ │     │                  │
│  │WebSpeech│ │     │ │ Tier 2: Timing   │ │     └──────────────────┘
│  │Whisper  │ │     │ ├──────────────────┤ │
│  └─────────┘ │     │ │ Tier 3: LLM      │ │     ┌──────────────────┐
│              │     │ ├──────────────────┤ │     │  User Profiles   │
│ onSpeechStart│     │ │ User Profile Adj │ │◀───▶│  (per-user       │
│ onPartialText│     │ └──────────────────┘ │     │   adaptation)    │
│ onSpeechEnd  │     └──────────────────────┘     └──────────────────┘
│ onAudioChunk │
└──────────────┘     Multilingual: 10 languages
```

## Custom Classifiers

Implement the `IntentClassifier` interface for custom classification logic:

```typescript
import type { IntentClassifier, ClassificationContext, ClassificationResult } from "ai-live-input-intent";

class MyClassifier implements IntentClassifier {
  classify(ctx: ClassificationContext): ClassificationResult {
    // Your logic here — analyze ctx.transcript, ctx.speechDurationMs, etc.
    return {
      intent: "interrupt",
      confidence: 0.9,
      transcript: ctx.transcript,
      latencyMs: 0,
      tier: "rule-based",
    };
  }
}
```

## License

MIT
