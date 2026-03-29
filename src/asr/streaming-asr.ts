/**
 * Streaming ASR adapters — thin wrappers around popular ASR/STT services
 * that feed partial transcripts into the IntentGate.
 *
 * Each adapter takes an IntentGate instance and pipes speech events into it.
 * Bring your own WebSocket/SDK connection — these just handle the event mapping.
 */

import type { IntentGate } from "../intent-gate.js";

// ─── Deepgram Streaming ASR ───

/**
 * Minimal Deepgram WebSocket message types.
 * See: https://developers.deepgram.com/docs/streaming
 */
export interface DeepgramMessage {
  type: string;
  channel?: {
    alternatives?: Array<{
      transcript?: string;
      confidence?: number;
    }>;
  };
  is_final?: boolean;
  speech_final?: boolean;
}

export interface DeepgramASRConfig {
  /** The WebSocket connection to Deepgram streaming API */
  ws: { addEventListener(event: string, handler: (msg: { data: string }) => void): void };
  /** The IntentGate to feed events into */
  gate: IntentGate;
  /**
   * Whether to trigger speech_start from Deepgram events.
   * Set to false if you handle VAD separately.
   * Default: true
   */
  handleVAD?: boolean;
}

export function connectDeepgramASR(config: DeepgramASRConfig): () => void {
  const { ws, gate, handleVAD = true } = config;
  let speechActive = false;

  const handler = (msg: { data: string }) => {
    let parsed: DeepgramMessage;
    try {
      parsed = JSON.parse(msg.data);
    } catch {
      return;
    }

    // Handle UtteranceEnd events (speech ended, no transcript)
    if (parsed.type === "UtteranceEnd") {
      if (speechActive) {
        speechActive = false;
        gate.onSpeechEnd();
      }
      return;
    }

    if (parsed.type !== "Results") return;

    const transcript = parsed.channel?.alternatives?.[0]?.transcript ?? "";

    // Detect speech start from first non-empty transcript
    if (handleVAD && !speechActive && transcript.trim()) {
      speechActive = true;
      gate.onSpeechStart();
    }

    if (transcript.trim()) {
      gate.onPartialTranscript(transcript);
    }

    // speech_final = user stopped speaking
    if (parsed.speech_final) {
      if (speechActive) {
        speechActive = false;
        gate.onSpeechEnd();
      }
    }
  };

  ws.addEventListener("message", handler);
  return () => {
    // Cleanup — caller should also close the ws
    speechActive = false;
  };
}

// ─── AssemblyAI Realtime ASR ───

export interface AssemblyAIMessage {
  message_type: "PartialTranscript" | "FinalTranscript" | "SessionBegins" | string;
  text?: string;
  confidence?: number;
}

export interface AssemblyAIASRConfig {
  ws: { addEventListener(event: string, handler: (msg: { data: string }) => void): void };
  gate: IntentGate;
  handleVAD?: boolean;
}

export function connectAssemblyAIASR(config: AssemblyAIASRConfig): () => void {
  const { ws, gate, handleVAD = true } = config;
  let speechActive = false;

  const handler = (msg: { data: string }) => {
    let parsed: AssemblyAIMessage;
    try {
      parsed = JSON.parse(msg.data);
    } catch {
      return;
    }

    const text = parsed.text ?? "";

    if (parsed.message_type === "PartialTranscript" && text.trim()) {
      if (handleVAD && !speechActive) {
        speechActive = true;
        gate.onSpeechStart();
      }
      gate.onPartialTranscript(text);
    }

    if (parsed.message_type === "FinalTranscript") {
      if (text.trim()) {
        gate.onPartialTranscript(text);
      }
      if (speechActive) {
        speechActive = false;
        gate.onSpeechEnd();
      }
    }
  };

  ws.addEventListener("message", handler);
  return () => {
    speechActive = false;
  };
}

// ─── Web Speech API (Browser) ───

export interface WebSpeechASRConfig {
  /** A SpeechRecognition instance (browser) */
  recognition: SpeechRecognitionLike;
  gate: IntentGate;
}

/** Minimal SpeechRecognition interface */
export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  start(): void;
  stop(): void;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [index: number]: { transcript: string };
      length: number;
    };
  };
}

export function connectWebSpeechASR(config: WebSpeechASRConfig): () => void {
  const { recognition, gate } = config;

  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onspeechstart = () => {
    gate.onSpeechStart();
  };

  recognition.onspeechend = () => {
    gate.onSpeechEnd();
  };

  recognition.onresult = (event: SpeechRecognitionEventLike) => {
    let fullTranscript = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      fullTranscript += event.results[i][0].transcript;
    }
    if (fullTranscript.trim()) {
      gate.onPartialTranscript(fullTranscript);
    }
  };

  recognition.start();

  return () => {
    recognition.onresult = null;
    recognition.onspeechstart = null;
    recognition.onspeechend = null;
    recognition.stop();
  };
}

// ─── Whisper Streaming (OpenAI or local whisper.cpp) ───

export interface WhisperStreamConfig {
  /** Function that receives audio chunks and returns partial transcripts */
  onTranscript: (callback: (transcript: string, isFinal: boolean) => void) => void;
  /** Function called when speech starts */
  onSpeechStart?: (callback: () => void) => void;
  /** Function called when speech ends */
  onSpeechEnd?: (callback: () => void) => void;
  gate: IntentGate;
}

export function connectWhisperStream(config: WhisperStreamConfig): void {
  const { gate } = config;

  config.onSpeechStart?.(() => {
    gate.onSpeechStart();
  });

  config.onSpeechEnd?.(() => {
    gate.onSpeechEnd();
  });

  config.onTranscript((transcript, isFinal) => {
    if (transcript.trim()) {
      gate.onPartialTranscript(transcript);
    }
    if (isFinal) {
      gate.onSpeechEnd();
    }
  });
}
