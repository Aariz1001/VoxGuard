const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  // Session management
  validateKey: () => ipcRenderer.invoke("validate-key"),
  startSession: (config) => ipcRenderer.invoke("start-session", config),
  endSession: () => ipcRenderer.invoke("end-session"),
  getState: () => ipcRenderer.invoke("get-state"),

  // Send mic audio (base64 PCM16)
  sendMicAudio: (data) => ipcRenderer.send("mic-audio", data),

  // Send speech recognition events
  sendSpeechEvent: (data) => ipcRenderer.send("speech-event", data),

  // Notify main process when AI audio starts/stops playing locally
  sendAiPlaybackState: (data) => ipcRenderer.send("ai-playback-state", data),

  // Receive events from main process
  onAiAudio: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("ai-audio", handler);
    return () => ipcRenderer.removeListener("ai-audio", handler);
  },
  onAiText: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("ai-text", handler);
    return () => ipcRenderer.removeListener("ai-text", handler);
  },
  onAiControl: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("ai-control", handler);
    return () => ipcRenderer.removeListener("ai-control", handler);
  },
  onGateEvent: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("gate-event", handler);
    return () => ipcRenderer.removeListener("gate-event", handler);
  },
  onSessionError: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("session-error", handler);
    return () => ipcRenderer.removeListener("session-error", handler);
  },
  onSessionClosed: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("session-closed", handler);
    return () => ipcRenderer.removeListener("session-closed", handler);
  },
  onSessionInfo: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("session-info", handler);
    return () => ipcRenderer.removeListener("session-info", handler);
  },
  onInputTranscript: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("input-transcript", handler);
    return () => ipcRenderer.removeListener("input-transcript", handler);
  },
  onOutputTranscript: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("output-transcript", handler);
    return () => ipcRenderer.removeListener("output-transcript", handler);
  },
  onVadEvent: (cb) => {
    const handler = (_e, data) => cb(data);
    ipcRenderer.on("vad-event", handler);
    return () => ipcRenderer.removeListener("vad-event", handler);
  },
});
