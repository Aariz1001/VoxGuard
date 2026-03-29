import type { IntentClassifier, ClassificationContext, ClassificationResult } from "../types.js";

/**
 * Tier 3: LLM-based classifier for ambiguous cases.
 *
 * Uses a fast, cheap model via any OpenAI-compatible API (OpenRouter, Gemini, etc.)
 * to classify intent from the partial transcript.
 *
 * Only invoked when the rule-based classifier returns "uncertain".
 */

export interface LLMClassifierConfig {
  /**
   * API endpoint (OpenAI-compatible chat completions).
   * Examples:
   *   - OpenRouter: "https://openrouter.ai/api/v1/chat/completions"
   *   - Gemini: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
   *   - Local: "http://localhost:11434/v1/chat/completions"
   */
  apiUrl: string;

  /** API key */
  apiKey: string;

  /**
   * Model to use. Should be fast and cheap.
   * Examples: "google/gemini-2.5-flash-lite", "openai/gpt-4.1-mini"
   */
  model: string;

  /** Timeout for the API call in ms. Default: 2000 */
  timeoutMs?: number;
}

const SYSTEM_PROMPT = `You are a turn-taking intent classifier for a live voice conversation.

The AI assistant is currently speaking. The user has begun talking. Given the user's partial transcript, classify their intent:

- "backchannel": The user is just acknowledging (e.g., "ok", "mmhmm", "right", "got it"). The AI should continue speaking.
- "interrupt": The user wants the floor (e.g., "ok but wait", "actually I think...", "hold on"). The AI should stop and listen.

Respond with ONLY a JSON object: {"intent": "backchannel" | "interrupt", "confidence": 0.0-1.0}
No other text.`;

export class LLMClassifier implements IntentClassifier {
  private config: LLMClassifierConfig;

  constructor(config: LLMClassifierConfig) {
    this.config = config;
  }

  async classify(ctx: ClassificationContext): Promise<ClassificationResult> {
    const startTime = Date.now();
    const timeoutMs = this.config.timeoutMs ?? 2000;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const response = await fetch(this.config.apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify({
          model: this.config.model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: `User is ${ctx.isSpeaking ? "still speaking" : "done speaking"}. Speech duration: ${ctx.speechDurationMs}ms.\n\nPartial transcript: "${ctx.transcript}"`,
            },
          ],
          max_tokens: 50,
          temperature: 0,
        }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        throw new Error(`LLM API returned ${response.status}`);
      }

      const data = await response.json();
      const content = data.choices?.[0]?.message?.content?.trim();

      if (!content) throw new Error("Empty LLM response");

      const parsed = JSON.parse(content);
      const intent = parsed.intent === "backchannel" ? "backchannel" : "interrupt";
      const confidence = Math.min(1, Math.max(0, Number(parsed.confidence) || 0.6));

      return {
        intent,
        confidence,
        transcript: ctx.transcript,
        latencyMs: Date.now() - startTime,
        tier: "llm",
      };
    } catch (err) {
      // LLM failed or timed out — return uncertain so the gate uses fallback
      return {
        intent: "uncertain",
        confidence: 0.3,
        transcript: ctx.transcript,
        latencyMs: Date.now() - startTime,
        tier: "llm",
      };
    }
  }
}
