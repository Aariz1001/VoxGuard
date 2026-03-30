import { app, BrowserWindow, ipcMain, nativeImage } from "electron";
import {
  GoogleGenAI,
  Modality,
  ActivityHandling,
  type LiveServerMessage,
  type LiveSendRealtimeInputParameters,
  type LiveSendClientContentParameters,
} from "@google/genai";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { readFileSync } from "fs";


// ─── Constants ──────────────────────────────────────────────────────

/** Latest Gemini Live model — 3.1 Flash */
const DEFAULT_LIVE_MODEL = "gemini-3.1-flash-live-preview";

/** LLM classifier model (non-live, for ambiguous intent) */
const LLM_CLASSIFIER_MODEL = "gemini-3.1-flash-lite-preview";

// ─── Types ──────────────────────────────────────────────────────────

interface SessionConfig {
  model?: string;
  voice?: string;
  systemInstruction?: string;
  useLLM?: boolean;
  maxWindowMs?: number;
  continuationWindowMs?: number;
  silenceThresholdMs?: number;
  confidenceThreshold?: number;
  /** Enable built-in Gemini input transcription (default: true) */
  useGeminiTranscription?: boolean;
  /** Enable emotional dialog adaptation (default: false) */
  enableAffectiveDialog?: boolean;
}

interface GateClassificationEvent {
  type: "classification";
  intent: string;
  confidence: number;
  transcript: string;
  latencyMs: number;
  tier: string;
}

interface MicAudioData {
  audio: string;       // base64 PCM16 @ 16kHz
  float32?: number[];  // raw float samples for energy analysis
}

interface SpeechEventData {
  type: "start" | "transcript" | "end";
  text?: string;
}

// Minimal shape of what we import from the parent dist/
interface IntentGateInstance {
  on(listener: (event: {
    type: string;
    result?: {
      intent: string;
      confidence: number;
      transcript: string;
      latencyMs: number;
      tier: string;
    };
  }) => void): () => void;
  setAdapter(adapter: unknown): void;
  onSpeechStart(): void;
  onPartialTranscript(transcript: string): void;
  onSpeechEnd(): void;
  onAudioChunk(samples: Float32Array, sampleRate: number): void;
  reset(): void;
  getState(): string;
}

/** Live session from @google/genai — typed to what we actually use */
interface LiveSession {
  sendRealtimeInput(params: LiveSendRealtimeInputParameters): void;
  sendClientContent(params: LiveSendClientContentParameters): void;
  close(): void;
}

// ─── Load .env from parent directory ────────────────────────────────

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = join(__dirname, "..", "..");

const envPath = join(projectRoot, ".env");
try {
  const envContent = readFileSync(envPath, "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx > 0) {
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim();
      if (!process.env[key]) process.env[key] = val;
    }
  }
} catch {
  /* .env is optional */
}

// ─── Dynamic imports from parent ESM dist ───────────────────────────

const { IntentGate } = await import(join(projectRoot, "dist", "intent-gate.js"));
const { EnergyClassifier } = await import(join(projectRoot, "dist", "classifiers", "energy-classifier.js"));
const { LLMClassifier } = await import(join(projectRoot, "dist", "classifiers", "llm-classifier.js"));

// ─── State ──────────────────────────────────────────────────────────

let win: BrowserWindow | null = null;
let liveSession: LiveSession | null = null;
let gate: IntentGateInstance | null = null;
let aiIsSpeaking = false;
let sessionActive = false;
/** True once Gemini sends setupComplete — safe to send audio */
let sessionReady = false;
/** Keepalive interval to prevent idle disconnect */
let keepaliveInterval: ReturnType<typeof setInterval> | null = null;
/** Debounce speech end when input transcription stops updating */
let inputSpeechEndTimer: ReturnType<typeof setTimeout> | null = null;
/** Whether Gemini's built-in transcription is active (bypasses Web Speech API) */
let geminiTranscriptionEnabled = false;
/** Accumulated input transcript from Gemini's server-side ASR */
let inputTranscriptBuffer = "";

// ─── Electron Window ────────────────────────────────────────────────

function createWindow(): void {
  const iconPath = join(__dirname, "..", "..", "assets", "logo.png");
  const icon = nativeImage.createFromPath(iconPath);

  win = new BrowserWindow({
    width: 1100,
    height: 800,
    minWidth: 900,
    minHeight: 700,
    titleBarStyle: "hiddenInset",
    backgroundColor: "#0a0a0f",
    icon,
    webPreferences: {
      preload: join(__dirname, "..", "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.loadFile(join(__dirname, "..", "renderer", "index.html"));
  win.webContents.openDevTools({ mode: "detach" });
}

app.whenReady().then(createWindow);
app.on("window-all-closed", () => app.quit());

// ─── IPC Handlers ───────────────────────────────────────────────────

ipcMain.handle("validate-key", async (): Promise<{ valid: boolean; error?: string }> => {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key.length < 10) {
    return { valid: false, error: "GEMINI_API_KEY not found in .env" };
  }
  try {
    const ai = new GoogleGenAI({ apiKey: key });
    // Validate by listing models — any successful API call proves the key works
    await ai.models.get({ model: "gemini-2.0-flash" });
    return { valid: true };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "Invalid API key";
    return { valid: false, error: msg };
  }
});

ipcMain.handle("start-session", async (_event, config?: SessionConfig): Promise<{ connected: boolean }> => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY not set");

  geminiTranscriptionEnabled = config?.useGeminiTranscription !== false;
  inputTranscriptBuffer = "";

  // ── Set up IntentGate with energy + optional LLM classifiers ──
  const energyClassifier = new EnergyClassifier({
    quietRmsThreshold: 0.02,
    loudRmsThreshold: 0.08,
  });

  let llmClassifier: unknown = undefined;
  if (config?.useLLM !== false) {
    llmClassifier = new LLMClassifier({
      endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      apiKey,
      model: LLM_CLASSIFIER_MODEL,
    });
  }

  gate = new IntentGate({
    maxWindowMs: config?.maxWindowMs ?? 3000,
    continuationWindowMs: config?.continuationWindowMs ?? 1500,
    silenceThresholdMs: config?.silenceThresholdMs ?? 700,
    confidenceThreshold: config?.confidenceThreshold ?? 0.7,
    energyClassifier,
    llmClassifier,
  }) as IntentGateInstance;

  // ── Forward gate events to renderer ──
  gate.on((event) => {
    if (!win || win.isDestroyed()) return;
    console.log("[GATE]", event.type, event.type === "classification" ? event.result : "");

    if (event.type === "classification" && event.result) {
      const { result } = event;
      const payload: GateClassificationEvent = {
        type: "classification",
        intent: result.intent,
        confidence: result.confidence,
        transcript: result.transcript,
        latencyMs: result.latencyMs,
        tier: result.tier,
      };
      win.webContents.send("gate-event", payload);

      if (result.intent === "backchannel") {
        win.webContents.send("ai-control", { action: "resume" });
      } else if (result.intent === "interrupt") {
        win.webContents.send("ai-control", { action: "stop" });
        // Signal to Gemini that the user is taking the floor
        if (liveSession) {
          try {
            liveSession.sendRealtimeInput({ activityStart: {} });
          } catch { /* session may already be closing */ }
        }
      }
    } else {
      win.webContents.send("gate-event", event);
    }
  });

  // ── Connect Gemini Live session ──
  const ai = new GoogleGenAI({ apiKey });
  const modelId = config?.model || DEFAULT_LIVE_MODEL;

  return new Promise<{ connected: boolean }>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Connection timeout (15s)")), 15000);

    ai.live
      .connect({
        model: modelId,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: config?.voice || "Aoede",
              },
            },
          },

          // ── Built-in transcription: Gemini transcribes both sides ──
          ...(geminiTranscriptionEnabled && {
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          }),

          // ── Affective dialog: if user opts in, Gemini adapts to emotion ──
          ...(config?.enableAffectiveDialog && {
            enableAffectiveDialog: true,
          }),

          // ── VoxGuard: disable auto-interruption so the gate decides ──
          // With NO_INTERRUPTION, Gemini won't cut off its own response
          // when the user speaks. We send activityStart manually only
          // when the gate classifies the speech as a real interrupt.
          realtimeInputConfig: {
            activityHandling: ActivityHandling.NO_INTERRUPTION,
            automaticActivityDetection: {
              disabled: false,  // keep server VAD for voiceActivity events
            },
          },

          systemInstruction:
            config?.systemInstruction ||
            "You are a helpful voice assistant. Keep your responses conversational and concise. Respond naturally to the user.",
        },
        callbacks: {
          onopen: () => {
            console.log("[LIVE] onopen — WebSocket connected");
          },

          onmessage: (msg: LiveServerMessage) => {
            if (!win || win.isDestroyed()) return;
            handleLiveMessage(msg);
          },

          onerror: (e: { error?: { message?: string } }) => {
            clearTimeout(timeout);
            console.error("[LIVE] onerror:", JSON.stringify(e));
            if (!sessionActive) {
              reject(new Error(e?.error?.message || "Connection failed"));
            }
            win?.webContents?.send("session-error", {
              error: e?.error?.message || "Session error",
            });
          },

          onclose: (e: CloseEvent) => {
            console.error(`[LIVE] onclose — code=${e.code} reason="${e.reason}"`);
            sessionActive = false;
            sessionReady = false;
            liveSession = null;
            aiIsSpeaking = false;
            clearInputSpeechEndTimer();
            if (keepaliveInterval) {
              clearInterval(keepaliveInterval);
              keepaliveInterval = null;
            }
            win?.webContents?.send("session-closed", {});
          },
        },
      })
      .then((session) => {
        clearTimeout(timeout);
        liveSession = session as unknown as LiveSession;
        sessionActive = true;
        console.log("[LIVE] session object received — session active");
        win?.webContents?.send("session-info", {
          model: modelId,
          transcription: geminiTranscriptionEnabled,
        });
        resolve({ connected: true });
      })
      .catch((err: Error) => {
        clearTimeout(timeout);
        console.error("[LIVE] connect() rejected:", err.message);
        if (!sessionActive) reject(err);
      });
  });
});

// ─── Silent keepalive ───────────────────────────────────────────────
// Gemini Live drops sessions that receive no audio shortly after setup.
// We send ~100ms of silence (1600 samples @ 16kHz) to keep it alive
// until real mic audio starts flowing.

function sendSilentKeepalive(): void {
  if (!liveSession || !sessionActive) return;
  try {
    // 1600 samples of silence as PCM16 = 3200 bytes → base64
    const silence = Buffer.alloc(3200); // all zeros = silence
    liveSession.sendRealtimeInput({
      audio: {
        data: silence.toString("base64"),
        mimeType: "audio/pcm;rate=16000",
      },
    });
  } catch {
    /* session may be closing */
  }
}

function clearInputSpeechEndTimer(): void {
  if (inputSpeechEndTimer) {
    clearTimeout(inputSpeechEndTimer);
    inputSpeechEndTimer = null;
  }
}

function finalizeInputSpeech(reason: string): void {
  clearInputSpeechEndTimer();

  if (gate && gate.getState() === "analyzing") {
    console.log(`[GATE] speech end — ${reason}`);
    gate.onSpeechEnd();
  }

  inputTranscriptBuffer = "";
}

function scheduleInputSpeechEnd(): void {
  clearInputSpeechEndTimer();
  inputSpeechEndTimer = setTimeout(() => {
    finalizeInputSpeech("transcription debounce");
  }, 600);
}

// ─── Gemini Live Message Handler ────────────────────────────────────
// Handles all message types from the Gemini Live server:
//   - Audio/text model turns → forward to renderer for playback
//   - interrupted flag → clear AI playback queue, signal gate
//   - turnComplete → mark AI done speaking
//   - inputTranscription → feed into IntentGate (better than Web Speech API)
//   - outputTranscription → show in UI
//   - voiceActivity → ACTIVITY_START/ACTIVITY_END drive the gate
//   - setupComplete → session is ready

function handleLiveMessage(msg: LiveServerMessage): void {
  if (!win || win.isDestroyed()) return;

  // ── Setup acknowledgement ──
  if (msg.setupComplete) {
    console.log("[LIVE] setupComplete — ready to send/receive audio");
    sessionReady = true;
    win.webContents.send("session-info", { setup: true });

    // Send an initial silent audio frame to prevent idle timeout.
    // Gemini Live closes sessions that receive no audio after setup.
    sendSilentKeepalive();

    // Keep sending silence every 3s while mic isn't active yet
    if (keepaliveInterval) clearInterval(keepaliveInterval);
    keepaliveInterval = setInterval(() => {
      if (!sessionActive || !liveSession) {
        if (keepaliveInterval) { clearInterval(keepaliveInterval); keepaliveInterval = null; }
        return;
      }
      sendSilentKeepalive();
    }, 3000);
  }

  // ── Server-side Voice Activity Detection ──
  // Gemini tells us when the user starts/stops speaking, which is more
  // reliable than client-side VAD since it runs on the full audio stream
  if (msg.voiceActivity) {
    console.log(`[LIVE] voiceActivity: ${msg.voiceActivity.voiceActivityType} | aiIsSpeaking=${aiIsSpeaking} | gateState=${gate?.getState() ?? "no-gate"}`);
    const type = msg.voiceActivity.voiceActivityType;
    if (type === "ACTIVITY_START") {
      // User started speaking — if AI is talking, trigger the gate
      if (aiIsSpeaking && gate && gate.getState() === "idle") {
        gate.onSpeechStart();
        win.webContents.send("gate-event", { type: "analyzing" });
      }
      win.webContents.send("vad-event", { speaking: true });
    } else if (type === "ACTIVITY_END") {
      // User stopped speaking
      if (gate && gate.getState() === "analyzing") {
        gate.onSpeechEnd();
      }
      win.webContents.send("vad-event", { speaking: false });
    }
  }

  // ── Model turn content (audio + text parts) ──
  const sc = msg.serverContent;
  if (sc) {
    const parts = sc.modelTurn?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData?.data) {
          aiIsSpeaking = true;
          win.webContents.send("ai-audio", {
            data: part.inlineData.data,
            mimeType: part.inlineData.mimeType || "audio/pcm;rate=24000",
          });
        }
        if (part.text) {
          win.webContents.send("ai-text", { text: part.text });
        }
      }
    }

    // ── Interruption: Gemini detected the user interrupted the model ──
    if (sc.interrupted) {
      aiIsSpeaking = false;
      clearInputSpeechEndTimer();
      win.webContents.send("ai-control", { action: "interrupted" });
    }

    // ── Turn complete: model finished generating ──
    if (sc.turnComplete) {
      console.log("[LIVE] turnComplete — awaiting local playback drain");
      win.webContents.send("ai-control", { action: "turn-complete" });
    }

    // ── Built-in input transcription (user's speech → text by Gemini) ──
    // This drives the IntentGate classifier. When the user speaks while
    // the AI is talking, we start analyzing; the gate decides if it's a
    // backchannel or a real interrupt.
    if (sc.inputTranscription?.text) {
      const text = sc.inputTranscription.text;
      inputTranscriptBuffer += text;

      console.log(`[LIVE] inputTranscription: "${text}" | aiIsSpeaking=${aiIsSpeaking} | gateState=${gate?.getState() ?? "no-gate"}`);

      // Start gate analysis when user speaks while AI is talking
      if (aiIsSpeaking && gate && gate.getState() === "idle") {
        console.log("[GATE] starting analysis — user spoke while AI is speaking");
        gate.onSpeechStart();
        win.webContents.send("gate-event", { type: "analyzing" });
      }

      // Feed transcript to IntentGate if analyzing
      if (gate && gate.getState() === "analyzing") {
        gate.onPartialTranscript(inputTranscriptBuffer);
        scheduleInputSpeechEnd();
      }

      // Send to renderer for display
      win.webContents.send("input-transcript", {
        text,
        accumulated: inputTranscriptBuffer,
        finished: sc.inputTranscription.finished ?? false,
      });

      // When transcription segment finishes, signal speech end to gate
      if (sc.inputTranscription.finished) {
        finalizeInputSpeech("transcription finished");
      }
    }

    // ── Output transcription (AI's speech → text by Gemini) ──
    if (sc.outputTranscription?.text) {
      win.webContents.send("output-transcript", {
        text: sc.outputTranscription.text,
        finished: sc.outputTranscription.finished ?? false,
      });
    }
  }
}

ipcMain.handle("end-session", async (): Promise<{ disconnected: boolean }> => {
  sessionActive = false;
  sessionReady = false;
  aiIsSpeaking = false;
  if (keepaliveInterval) {
    clearInterval(keepaliveInterval);
    keepaliveInterval = null;
  }
  clearInputSpeechEndTimer();
  inputTranscriptBuffer = "";
  if (liveSession) {
    try {
      liveSession.close();
    } catch {
      /* ignore */
    }
    liveSession = null;
  }
  if (gate) {
    gate.reset();
    gate = null;
  }
  return { disconnected: true };
});

// ─── Mic audio from renderer (base64 PCM16 @ 16kHz) ────────────────
ipcMain.on("mic-audio", (_event, data: MicAudioData) => {
  if (!sessionActive || !liveSession) {
    if (sessionActive && !liveSession) {
      console.warn("[MIC-AUDIO] sessionActive but liveSession is null — dropped");
    }
    return;
  }
  if (!sessionReady) {
    console.warn("[MIC-AUDIO] session not ready (no setupComplete yet) — dropped");
    return;
  }

  // Real mic audio is flowing — stop the keepalive silence
  if (keepaliveInterval) {
    clearInterval(keepaliveInterval);
    keepaliveInterval = null;
  }

  // Send audio to Gemini — the Live API accepts base64 PCM
  try {
    liveSession.sendRealtimeInput({
      audio: {
        data: data.audio,
        mimeType: "audio/pcm;rate=16000",
      },
    });
  } catch (err) {
    console.error("[MIC-AUDIO] sendRealtimeInput error:", err);
  }

  // Also feed energy classifier locally (runs even during backchannel analysis)
  if (gate && data.float32) {
    const samples = new Float32Array(data.float32);
    gate.onAudioChunk(samples, 16000);
  }
});

ipcMain.on("ai-playback-state", (_event, data: { playing: boolean }) => {
  aiIsSpeaking = data.playing;
  console.log(`[AI] playback ${data.playing ? "started" : "stopped"}`);

  if (!data.playing && gate?.getState() === "analyzing") {
    finalizeInputSpeech("ai playback stopped");
  }
});
// ─── Speech recognition events from renderer (Web Speech API fallback) ──
// When Gemini transcription is enabled, the server-side inputTranscription
// is preferred (it sees full audio context). Web Speech API events are still
// used as a fallback for the speech start/end signals.
ipcMain.on("speech-event", (_event, data: SpeechEventData) => {
  if (!gate) return;

  switch (data.type) {
    case "start":
      // Only use Web Speech start if we don't have server VAD
      if (!geminiTranscriptionEnabled && aiIsSpeaking) {
        gate.onSpeechStart();
        win?.webContents?.send("gate-event", { type: "analyzing" });
      }
      break;
    case "transcript":
      // Only feed Web Speech transcripts if Gemini transcription is off
      if (!geminiTranscriptionEnabled && data.text) {
        gate.onPartialTranscript(data.text);
      }
      break;
    case "end":
      if (!geminiTranscriptionEnabled) {
        gate.onSpeechEnd();
      }
      break;
  }
});

ipcMain.handle("get-state", () => ({
  sessionActive,
  aiIsSpeaking,
  geminiTranscriptionEnabled,
  hasApiKey: !!process.env.GEMINI_API_KEY,
}));
