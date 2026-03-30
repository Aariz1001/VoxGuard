/// <reference path="../src/preload-api.d.ts" />

/* ─── Web Speech API type declarations (Chromium/Electron) ────────── */
/* eslint-disable @typescript-eslint/no-empty-interface */

interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}
interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}
// Use a distinct name to avoid conflicts with built-in DOM types when available
type SpeechRecognitionErrorEv = Event & {
  readonly error: string;
  readonly message: string;
};
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: ((this: SpeechRecognition, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognition, ev: SpeechRecognitionEvent) => void) | null;
  onend: ((this: SpeechRecognition, ev: Event) => void) | null;
  onerror: ((this: SpeechRecognition, ev: SpeechRecognitionErrorEv) => void) | null;
}

declare let webkitSpeechRecognition: { new(): SpeechRecognition } | undefined;
declare interface Window {
  SpeechRecognition?: { new(): SpeechRecognition };
}

// ─── Types ──────────────────────────────────────────────────────────

interface VisualizerState {
  analyser: AnalyserNode | null;
  dataArray: Uint8Array | null;
  animationId: number;
  mode: "idle" | "mic" | "ai" | "analyzing";
  intentColor: string;
}

interface AppState {
  micStream: MediaStream | null;
  audioCtx: AudioContext | null;
  workletNode: AudioWorkletNode | null;
  speechRecognition: SpeechRecognition | null; // eslint-disable-line no-use-before-define
  aiAudioQueue: ArrayBuffer[];
  aiPlaying: boolean;
  sessionActive: boolean;
  micActive: boolean;
  geminiTranscription: boolean;
}

// ─── DOM Elements ───────────────────────────────────────────────────

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const btnConnect = $<HTMLButtonElement>("btnConnect");
const btnDisconnect = $<HTMLButtonElement>("btnDisconnect");
const btnMic = $<HTMLButtonElement>("btnMic");
const canvas = $<HTMLCanvasElement>("visualizer");
const intentBadge = $<HTMLDivElement>("intentBadge");
const transcriptLog = $<HTMLDivElement>("transcriptLog");
const toast = $<HTMLDivElement>("toast");
const toastMsg = $<HTMLSpanElement>("toastMsg");
const toastClose = $<HTMLButtonElement>("toastClose");

// Classification info elements
const infoIntent = $<HTMLSpanElement>("infoIntent");
const infoConfidence = $<HTMLSpanElement>("infoConfidence");
const infoTier = $<HTMLSpanElement>("infoTier");
const infoLatency = $<HTMLSpanElement>("infoLatency");

// Settings
const settingVoice = $<HTMLSelectElement>("settingVoice");
const settingMaxWindow = $<HTMLInputElement>("settingMaxWindow");
const settingContinuation = $<HTMLInputElement>("settingContinuation");
const settingSilence = $<HTMLInputElement>("settingSilence");
const settingConfidence = $<HTMLInputElement>("settingConfidence");
const settingLLM = $<HTMLInputElement>("settingLLM");
const settingInstruction = $<HTMLTextAreaElement>("settingInstruction");

// Status dots
const apiDot = document.querySelector("#apiStatus .dot") as HTMLSpanElement;
const sessionDot = document.querySelector("#sessionStatus .dot") as HTMLSpanElement;
const micDot = document.querySelector("#micStatus .dot") as HTMLSpanElement;

// ─── State ──────────────────────────────────────────────────────────

const state: AppState = {
  micStream: null,
  audioCtx: null,
  workletNode: null,
  speechRecognition: null,
  aiAudioQueue: [],
  aiPlaying: false,
  sessionActive: false,
  micActive: false,
  geminiTranscription: false,
};

const vis: VisualizerState = {
  analyser: null,
  dataArray: null,
  animationId: 0,
  mode: "idle",
  intentColor: "rgba(99, 102, 241, 0.4)",
};

const ctx = canvas.getContext("2d")!;

// ─── Initialization ─────────────────────────────────────────────────

async function init(): Promise<void> {
  // Validate API key
  const result = await window.api.validateKey();
  if (result.valid) {
    setDot(apiDot, "ok");
    btnConnect.disabled = false;
  } else {
    setDot(apiDot, "error");
    showToast(result.error || "API key validation failed");
  }

  // Wire up buttons
  btnConnect.addEventListener("click", connectSession);
  btnDisconnect.addEventListener("click", disconnectSession);
  btnMic.addEventListener("click", toggleMic);
  toastClose.addEventListener("click", hideToast);

  // Wire up IPC events
  window.api.onAiAudio(handleAiAudio);
  window.api.onAiText(handleAiText);
  window.api.onAiControl(handleAiControl);
  window.api.onGateEvent(handleGateEvent);
  window.api.onSessionError((data) => showToast(data.error));
  window.api.onSessionClosed(() => {
    state.sessionActive = false;
    setDot(sessionDot, "idle");
    updateButtons();
    addSystemMessage("Session closed by server");
  });
  window.api.onSessionInfo((data) => {
    if (data.model) addSystemMessage(`Model: ${data.model}`);
    if (data.transcription !== undefined) {
      state.geminiTranscription = data.transcription;
      addSystemMessage(`Gemini transcription: ${data.transcription ? "enabled" : "disabled"}`);
    }
  });
  window.api.onInputTranscript((data) => {
    // Gemini's built-in transcription of user speech
    if (data.finished && data.accumulated.trim()) {
      addUserMessage(data.accumulated.trim());
    }
  });
  window.api.onOutputTranscript((data) => {
    // Gemini's built-in transcription of AI speech
    if (data.text) {
      addAiMessage(data.text);
    }
  });
  window.api.onVadEvent((data) => {
    // Server-side VAD — update visualizer
    if (data.speaking) {
      vis.mode = "analyzing";
    } else if (state.micActive && vis.mode === "analyzing") {
      vis.mode = "mic";
    }
  });

  // Start visualizer loop
  drawVisualizer();
}

// ─── Session Management ─────────────────────────────────────────────

async function connectSession(): Promise<void> {
  btnConnect.disabled = true;
  btnConnect.querySelector(".btn-icon")!.textContent = "⏳";

  try {
    const config = getSettings();
    await window.api.startSession(config);

    state.sessionActive = true;
    setDot(sessionDot, "ok");
    addSystemMessage("Connected to Gemini Live API");
    updateButtons();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Connection failed";
    showToast(msg);
    setDot(sessionDot, "error");
  } finally {
    btnConnect.querySelector(".btn-icon")!.textContent = "⚡";
    btnConnect.disabled = state.sessionActive;
  }
}

async function disconnectSession(): Promise<void> {
  await stopMic();
  try {
    await window.api.endSession();
  } catch { /* ignore */ }

  state.sessionActive = false;
  setDot(sessionDot, "idle");
  addSystemMessage("Disconnected");
  updateButtons();
  setIntent("idle");
}

function getSettings() {
  return {
    voice: settingVoice.value,
    maxWindowMs: parseInt(settingMaxWindow.value, 10),
    continuationWindowMs: parseInt(settingContinuation.value, 10),
    silenceThresholdMs: parseInt(settingSilence.value, 10),
    confidenceThreshold: parseFloat(settingConfidence.value),
    useLLM: settingLLM.checked,
    systemInstruction: settingInstruction.value || undefined,
    useGeminiTranscription: true,
  };
}

// ─── Microphone ─────────────────────────────────────────────────────

async function toggleMic(): Promise<void> {
  if (state.micActive) {
    await stopMic();
  } else {
    await startMic();
  }
}

async function startMic(): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        sampleRate: 16000,
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });

    state.micStream = stream;
    state.audioCtx = new AudioContext({ sampleRate: 16000 });
    const source = state.audioCtx.createMediaStreamSource(stream);

    // Analyser for visualizer
    vis.analyser = state.audioCtx.createAnalyser();
    vis.analyser.fftSize = 256;
    vis.dataArray = new Uint8Array(vis.analyser.frequencyBinCount);
    source.connect(vis.analyser);

    // Audio worklet for PCM extraction
    await state.audioCtx.audioWorklet.addModule("audio-processor.js");
    state.workletNode = new AudioWorkletNode(state.audioCtx, "pcm-processor");
    source.connect(state.workletNode);

    state.workletNode.port.onmessage = (e: MessageEvent) => {
      if (!state.sessionActive) return;

      const float32: Float32Array = e.data.audio;

      // Convert Float32 → PCM16 → base64
      const pcm16 = float32ToPcm16(float32);
      const base64 = arrayBufferToBase64(pcm16.buffer as ArrayBuffer);

      window.api.sendMicAudio({
        audio: base64,
        float32: Array.from(float32),
      });
    };

    // Start speech recognition (only as fallback when Gemini transcription is off)
    if (!state.geminiTranscription) {
      startSpeechRecognition();
    }

    state.micActive = true;
    vis.mode = "mic";
    setDot(micDot, "active");
    updateButtons();
    addSystemMessage("Microphone active");
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Microphone access denied";
    showToast(msg);
    setDot(micDot, "error");
  }
}

async function stopMic(): Promise<void> {
  if (state.workletNode) {
    state.workletNode.disconnect();
    state.workletNode = null;
  }
  if (state.audioCtx) {
    await state.audioCtx.close().catch(() => {});
    state.audioCtx = null;
  }
  if (state.micStream) {
    state.micStream.getTracks().forEach((t) => t.stop());
    state.micStream = null;
  }
  stopSpeechRecognition();

  vis.analyser = null;
  vis.dataArray = null;
  vis.mode = state.sessionActive ? "idle" : "idle";

  state.micActive = false;
  setDot(micDot, "idle");
  updateButtons();
}

// ─── Speech Recognition (Web Speech API) ────────────────────────────

function startSpeechRecognition(): void {
  const SR = window.SpeechRecognition || webkitSpeechRecognition;

  if (!SR) {
    addSystemMessage("⚠ Speech recognition not available in this browser");
    return;
  }

  const recognition = new SR();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = "en-US";

  recognition.onstart = () => {
    window.api.sendSpeechEvent({ type: "start" });
  };

  recognition.onresult = (event: SpeechRecognitionEvent) => {
    let interim = "";
    let final = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        final += transcript;
      } else {
        interim += transcript;
      }
    }

    const text = interim || final;
    if (text) {
      window.api.sendSpeechEvent({ type: "transcript", text });
    }

    if (final) {
      addUserMessage(final.trim());
    }
  };

  recognition.onend = () => {
    window.api.sendSpeechEvent({ type: "end" });
    // Restart if still active
    if (state.micActive) {
      try { recognition.start(); } catch { /* already started */ }
    }
  };

  recognition.onerror = (event: SpeechRecognitionErrorEv) => {
    if (event.error !== "aborted" && event.error !== "no-speech") {
      console.warn("Speech recognition error:", event.error);
    }
  };

  recognition.start();
  state.speechRecognition = recognition;
}

function stopSpeechRecognition(): void {
  if (state.speechRecognition) {
    state.speechRecognition.abort();
    state.speechRecognition = null;
  }
}

// ─── AI Audio Playback ──────────────────────────────────────────────

let playbackCtx: AudioContext | null = null;
let playbackNextTime = 0;

function handleAiAudio(data: { data: string; mimeType: string }): void {
  // Decode base64 PCM to Float32 and queue for playback
  const pcmBytes = base64ToArrayBuffer(data.data);
  state.aiAudioQueue.push(pcmBytes);
  vis.mode = "ai";

  if (!state.aiPlaying) {
    state.aiPlaying = true;
    window.api.sendAiPlaybackState({ playing: true });
    playAiAudioQueue();
  }
}

function playAiAudioQueue(): void {
  if (!state.aiAudioQueue.length) {
    state.aiPlaying = false;
    window.api.sendAiPlaybackState({ playing: false });
    if (state.micActive) vis.mode = "mic";
    return;
  }

  if (!playbackCtx || playbackCtx.state === "closed") {
    playbackCtx = new AudioContext({ sampleRate: 24000 });
    playbackNextTime = playbackCtx.currentTime;
  }

  const pcmBytes = state.aiAudioQueue.shift()!;
  const int16 = new Int16Array(pcmBytes);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }

  const buffer = playbackCtx.createBuffer(1, float32.length, 24000);
  buffer.getChannelData(0).set(float32);

  const source = playbackCtx.createBufferSource();
  source.buffer = buffer;
  source.connect(playbackCtx.destination);

  const startTime = Math.max(playbackCtx.currentTime, playbackNextTime);
  source.start(startTime);
  playbackNextTime = startTime + buffer.duration;

  source.onended = () => playAiAudioQueue();
}

function stopAiPlayback(): void {
  state.aiAudioQueue.length = 0;
  state.aiPlaying = false;
  window.api.sendAiPlaybackState({ playing: false });
  if (playbackCtx && playbackCtx.state !== "closed") {
    playbackCtx.close().catch(() => {});
    playbackCtx = null;
  }
  playbackNextTime = 0;
  if (state.micActive) vis.mode = "mic";
}

function handleAiText(data: { text: string }): void {
  addAiMessage(data.text);
}

function handleAiControl(data: { action: string }): void {
  switch (data.action) {
    case "stop":
      stopAiPlayback();
      break;
    case "interrupted":
      // Gemini detected user interruption — clear playback immediately
      stopAiPlayback();
      addSystemMessage("AI interrupted by user");
      break;
    case "resume":
      // AI continues — nothing to stop
      break;
    case "turn-complete":
      // AI finished its turn
      vis.mode = state.micActive ? "mic" : "idle";
      break;
  }
}

// ─── Gate Events ────────────────────────────────────────────────────

function handleGateEvent(data: import("../src/preload-api").GateEvent): void {
  const type = data.type as string;

  if (type === "classification") {
    const intent = data.intent as string;
    const confidence = data.confidence as number;
    const tier = data.tier as string;
    const latency = data.latencyMs as number;
    const transcript = data.transcript as string;

    setIntent(intent);
    updateClassificationInfo(intent, confidence, tier, latency);
    addGateMessage(intent, confidence, transcript, tier);
  } else if (type === "analyzing") {
    setIntent("analyzing");
  } else if (type === "speech_start") {
    vis.mode = "analyzing";
  }
}

function setIntent(intent: string): void {
  const badge = intentBadge;
  badge.className = "intent-badge";
  const label = badge.querySelector(".intent-label")!;

  switch (intent) {
    case "backchannel":
      badge.classList.add("backchannel");
      label.textContent = "Backchannel";
      vis.intentColor = "rgba(16, 185, 129, 0.5)";
      break;
    case "interrupt":
      badge.classList.add("interrupt");
      label.textContent = "Interrupt";
      vis.intentColor = "rgba(244, 63, 94, 0.5)";
      break;
    case "uncertain":
      badge.classList.add("uncertain");
      label.textContent = "Uncertain";
      vis.intentColor = "rgba(245, 158, 11, 0.5)";
      break;
    case "analyzing":
      badge.classList.add("analyzing");
      label.textContent = "Analyzing...";
      vis.intentColor = "rgba(99, 102, 241, 0.5)";
      break;
    default:
      label.textContent = "Idle";
      vis.intentColor = "rgba(99, 102, 241, 0.2)";
  }

  // Auto-reset to idle after 3s
  if (intent !== "idle" && intent !== "analyzing") {
    setTimeout(() => {
      if (badge.classList.contains(intent)) {
        setIntent("idle");
      }
    }, 3000);
  }
}

function updateClassificationInfo(intent: string, confidence: number, tier: string, latency: number): void {
  infoIntent.textContent = intent.charAt(0).toUpperCase() + intent.slice(1);
  infoIntent.style.color =
    intent === "backchannel" ? "var(--backchannel)" :
    intent === "interrupt"   ? "var(--interrupt)" :
    "var(--uncertain)";

  infoConfidence.textContent = `${(confidence * 100).toFixed(0)}%`;
  infoConfidence.innerHTML += `
    <span class="confidence-bar">
      <span class="confidence-fill" style="width:${confidence * 100}%;background:${
        intent === "backchannel" ? "var(--backchannel)" :
        intent === "interrupt"   ? "var(--interrupt)" :
        "var(--uncertain)"
      }"></span>
    </span>`;

  infoTier.textContent = tier;
  infoLatency.textContent = `${latency}ms`;
}

// ─── Transcript Log ─────────────────────────────────────────────────

function clearEmptyState(): void {
  const empty = transcriptLog.querySelector(".transcript-empty");
  if (empty) empty.remove();
}

function addUserMessage(text: string): void {
  clearEmptyState();
  const div = document.createElement("div");
  div.className = "msg msg-user";
  div.textContent = text;
  transcriptLog.appendChild(div);
  transcriptLog.scrollTop = transcriptLog.scrollHeight;
}

function addAiMessage(text: string): void {
  clearEmptyState();
  // Append to last AI message if exists, otherwise create new
  const last = transcriptLog.lastElementChild;
  if (last?.classList.contains("msg-ai")) {
    last.textContent = (last.textContent || "") + text;
  } else {
    const div = document.createElement("div");
    div.className = "msg msg-ai";
    div.textContent = text;
    transcriptLog.appendChild(div);
  }
  transcriptLog.scrollTop = transcriptLog.scrollHeight;
}

function addSystemMessage(text: string): void {
  clearEmptyState();
  const div = document.createElement("div");
  div.className = "msg msg-system";
  div.textContent = text;
  transcriptLog.appendChild(div);
  transcriptLog.scrollTop = transcriptLog.scrollHeight;
}

function addGateMessage(intent: string, confidence: number, transcript: string, tier: string): void {
  clearEmptyState();
  const div = document.createElement("div");
  div.className = `msg msg-gate ${intent}`;
  div.textContent = `${intent.toUpperCase()} (${(confidence * 100).toFixed(0)}%) — "${transcript}" [${tier}]`;
  transcriptLog.appendChild(div);
  transcriptLog.scrollTop = transcriptLog.scrollHeight;
}

// ─── Visualizer ─────────────────────────────────────────────────────

function drawVisualizer(): void {
  vis.animationId = requestAnimationFrame(drawVisualizer);

  const W = canvas.width;
  const H = canvas.height;
  const cx = W / 2;
  const cy = H / 2;

  ctx.clearRect(0, 0, W, H);

  // Background glow
  const bgGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 160);
  bgGrad.addColorStop(0, vis.intentColor);
  bgGrad.addColorStop(1, "transparent");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Get audio data
  let levels: number[] = [];
  if (vis.analyser && vis.dataArray) {
    vis.analyser.getByteFrequencyData(vis.dataArray as Uint8Array<ArrayBuffer>);
    const barCount = 64;
    const step = Math.floor(vis.dataArray.length / barCount);
    for (let i = 0; i < barCount; i++) {
      levels.push(vis.dataArray[i * step] / 255);
    }
  } else {
    // Idle animation
    const t = Date.now() / 1000;
    for (let i = 0; i < 64; i++) {
      levels.push(0.05 + 0.03 * Math.sin(t * 2 + i * 0.3));
    }
  }

  // Draw circular bars
  const barCount = levels.length;
  const innerR = 60;
  const maxBarH = 80;

  ctx.save();
  ctx.translate(cx, cy);

  for (let i = 0; i < barCount; i++) {
    const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2;
    const level = levels[i];
    const barH = innerR + level * maxBarH;

    ctx.save();
    ctx.rotate(angle);

    const grad = ctx.createLinearGradient(0, innerR, 0, barH);
    grad.addColorStop(0, vis.intentColor);
    grad.addColorStop(1, vis.intentColor.replace(/[\d.]+\)$/, "0)"));
    ctx.fillStyle = grad;

    const barWidth = Math.max(2, (2 * Math.PI * innerR) / barCount * 0.6);
    ctx.fillRect(-barWidth / 2, innerR, barWidth, level * maxBarH);
    ctx.restore();
  }

  // Center circle
  const centerGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, innerR - 5);
  centerGrad.addColorStop(0, "rgba(15, 15, 26, 0.9)");
  centerGrad.addColorStop(1, "rgba(15, 15, 26, 0.6)");
  ctx.fillStyle = centerGrad;
  ctx.beginPath();
  ctx.arc(0, 0, innerR - 5, 0, Math.PI * 2);
  ctx.fill();

  // Mode indicator in center
  ctx.fillStyle = vis.mode === "ai" ? "var(--backchannel)" : vis.mode === "mic" ? "var(--accent)" : "#555570";
  ctx.font = "24px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const icon = vis.mode === "ai" ? "🔊" : vis.mode === "mic" ? "🎤" : vis.mode === "analyzing" ? "⏳" : "●";
  ctx.fillText(icon, 0, 0);

  ctx.restore();
}

// ─── Utilities ──────────────────────────────────────────────────────

function float32ToPcm16(float32: Float32Array): Int16Array {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return pcm16;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function setDot(dot: HTMLSpanElement, state: "idle" | "ok" | "error" | "active"): void {
  dot.className = `dot dot-${state}`;
}

function updateButtons(): void {
  btnConnect.disabled = state.sessionActive;
  btnDisconnect.disabled = !state.sessionActive;
  btnMic.disabled = !state.sessionActive;

  if (state.micActive) {
    btnMic.classList.add("recording");
    btnMic.querySelector(".btn-icon")!.textContent = "⏹";
    btnMic.querySelector(".btn-icon")!.nextSibling!.textContent = " Stop Mic";
  } else {
    btnMic.classList.remove("recording");
    btnMic.querySelector(".btn-icon")!.textContent = "🎤";
    btnMic.querySelector(".btn-icon")!.nextSibling!.textContent = " Start Mic";
  }
}

function showToast(msg: string): void {
  toastMsg.textContent = msg;
  toast.hidden = false;
  setTimeout(hideToast, 6000);
}

function hideToast(): void {
  toast.hidden = true;
}

// ─── Boot ───────────────────────────────────────────────────────────

init();
