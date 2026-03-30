/** Type declarations for the preload bridge exposed via contextBridge */

export interface SessionConfig {
  model?: string;
  voice?: string;
  systemInstruction?: string;
  useLLM?: boolean;
  maxWindowMs?: number;
  continuationWindowMs?: number;
  silenceThresholdMs?: number;
  confidenceThreshold?: number;
  /** Enable Gemini's built-in input transcription (default: true) */
  useGeminiTranscription?: boolean;
  /** Enable emotional dialog adaptation */
  enableAffectiveDialog?: boolean;
}

export interface GateClassification {
  type: "classification";
  intent: "backchannel" | "interrupt" | "uncertain";
  confidence: number;
  transcript: string;
  latencyMs: number;
  tier: "rule-based" | "continuation" | "llm" | "timeout";
}

export interface GateEvent {
  type: string;
  intent?: string;
  confidence?: number;
  transcript?: string;
  latencyMs?: number;
  tier?: string;
}

export interface ElectronAPI {
  validateKey(): Promise<{ valid: boolean; error?: string }>;
  startSession(config?: SessionConfig): Promise<{ connected: boolean }>;
  endSession(): Promise<{ disconnected: boolean }>;
  getState(): Promise<{
    sessionActive: boolean;
    aiIsSpeaking: boolean;
    geminiTranscriptionEnabled: boolean;
    hasApiKey: boolean;
  }>;

  sendMicAudio(data: { audio: string; float32?: number[] }): void;
  sendSpeechEvent(data: { type: "start" | "transcript" | "end"; text?: string }): void;
  sendAiPlaybackState(data: { playing: boolean }): void;

  onAiAudio(cb: (data: { data: string; mimeType: string }) => void): () => void;
  onAiText(cb: (data: { text: string }) => void): () => void;
  onAiControl(cb: (data: { action: string }) => void): () => void;
  onGateEvent(cb: (data: GateEvent) => void): () => void;
  onSessionError(cb: (data: { error: string }) => void): () => void;
  onSessionClosed(cb: (data: Record<string, unknown>) => void): () => void;
  onSessionInfo(cb: (data: { model?: string; transcription?: boolean; setup?: boolean }) => void): () => void;
  onInputTranscript(cb: (data: { text: string; accumulated: string; finished: boolean }) => void): () => void;
  onOutputTranscript(cb: (data: { text: string; finished: boolean }) => void): () => void;
  onVadEvent(cb: (data: { speaking: boolean }) => void): () => void;
}

declare global {
  interface Window {
    api: ElectronAPI;
  }
}
