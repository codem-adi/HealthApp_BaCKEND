import aiConfig from "../config/ai.js";
import { GeminiProvider } from "./providers/GeminiProvider.js";

/**
 * AIService — the single entry point the rest of the app should use.
 *
 * It picks a concrete AIProvider based on `AI_PROVIDER` (via config/ai.js)
 * and exposes one method: `chat(prompt)`. Callers never import a provider
 * directly and never know which AI vendor is behind the response.
 */
export class AIService {
  constructor() {
    // Deliberately NOT instantiated here. If we built the provider eagerly
    // (e.g. in the constructor), a missing/invalid API key would throw
    // during module import and crash the entire backend at startup — not
    // just the AI feature. Instead we build it lazily on first use, so a
    // misconfigured AI provider only ever affects AI Coach requests.
    this._provider = null;
  }

  /**
   * @param {string} providerName
   * @returns {import("./AIProvider.js").AIProvider}
   */
  static _createProvider(providerName) {
    if (providerName === "gemini") {
      return new GeminiProvider();
    }

    // Future:
    // if (providerName === "openai") return new OpenAIProvider();
    // if (providerName === "claude") return new ClaudeProvider();
    // if (providerName === "groq") return new GroqProvider();

    throw new Error(`Unsupported AI_PROVIDER "${providerName}". Only "gemini" is supported right now.`);
  }

  /**
   * @returns {import("./AIProvider.js").AIProvider}
   */
  _getProvider() {
    if (!this._provider) {
      this._provider = AIService._createProvider(aiConfig.provider);
    }
    return this._provider;
  }

  /**
   * @param {string} prompt
   * @returns {Promise<{ success: boolean, provider: string, model?: string, answer: string, errorCode?: string, errorDetail?: string }>}
   */
  async chat(prompt) {
    let provider;
    try {
      provider = this._getProvider();
    } catch (err) {
      return {
        success: false,
        provider: aiConfig.provider,
        model: aiConfig.model,
        answer: "AI is not configured correctly. Please check the server's AI provider settings.",
        errorCode: "NOT_CONFIGURED",
        errorDetail: err instanceof Error ? err.message : undefined,
      };
    }

    try {
      const answer = await provider.chat(prompt);
      return {
        success: true,
        provider: aiConfig.provider,
        model: aiConfig.model,
        answer,
      };
    } catch (err) {
      const errorCode = err?.errorCode || "UNKNOWN";
      const errorDetail = err?.errorDetail || err?.rawError || "";
      console.error("[AIService] chat failed:", {
        provider: aiConfig.provider,
        model: aiConfig.model,
        errorCode,
        errorDetail,
      });
      return {
        success: false,
        provider: aiConfig.provider,
        model: aiConfig.model,
        answer: err instanceof Error ? err.message : "Something went wrong while generating an AI response.",
        errorCode,
        errorDetail,
      };
    }
  }
}

export default AIService;
