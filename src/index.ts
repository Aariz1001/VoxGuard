// Core
export { IntentGate } from "./intent-gate.js";

// Types
export type {
  IntentClass,
  ClassificationResult,
  IntentClassifier,
  ClassificationContext,
  IntentGateConfig,
  IntentGateEvent,
  IntentGateListener,
  ProviderAdapter,
} from "./types.js";

// Classifiers
export { RuleBasedClassifier } from "./classifiers/rule-based.js";
export type { RuleBasedConfig } from "./classifiers/rule-based.js";
export { LLMClassifier } from "./classifiers/llm-classifier.js";
export type { LLMClassifierConfig } from "./classifiers/llm-classifier.js";
export { EnergyClassifier } from "./classifiers/energy-classifier.js";
export type { EnergyClassifierConfig, AudioFeatures } from "./classifiers/energy-classifier.js";

// Adapters
export { GeminiLiveAdapter } from "./adapters/gemini-live.js";
export type { GeminiLiveAdapterConfig, GeminiLiveSession } from "./adapters/gemini-live.js";
export { OpenAIRealtimeAdapter } from "./adapters/openai-realtime.js";
export type { OpenAIRealtimeAdapterConfig, WebSocketLike } from "./adapters/openai-realtime.js";
export { GenericAdapter } from "./adapters/generic.js";
export type { GenericAdapterConfig } from "./adapters/generic.js";

// User Profiles (per-user adaptation)
export { UserProfile, UserProfileStore } from "./user-profile.js";
export type { UserProfileData } from "./user-profile.js";

// Streaming ASR Integrations
export {
  connectDeepgramASR,
  connectAssemblyAIASR,
  connectWebSpeechASR,
  connectWhisperStream,
} from "./asr/streaming-asr.js";
export type {
  DeepgramASRConfig,
  AssemblyAIASRConfig,
  WebSpeechASRConfig,
  WhisperStreamConfig,
} from "./asr/streaming-asr.js";

// Multilingual Tokens
export {
  ALL_LANGUAGES,
  getMultilingualTokens,
  getAllMultilingualTokens,
  ARABIC, SPANISH, FRENCH, GERMAN, JAPANESE,
  KOREAN, HINDI, CHINESE, PORTUGUESE, URDU,
} from "./languages/tokens.js";
export type { LanguageTokenSet } from "./languages/tokens.js";
