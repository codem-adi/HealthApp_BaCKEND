import { AIProvider } from "../AIProvider.js";
import aiConfig from "../../config/ai.js";

/**
 * GeminiProvider — the ONLY provider implemented right now.
 *
 * Uses the official Google GenAI SDK (`@google/genai`) with the
 * configured Gemini model. All Gemini-specific code (SDK usage, error
 * shapes, request/response formatting) is intentionally kept inside this
 * file so the rest of the app never needs to know Gemini exists.
 *
 * Implements the AIProvider contract: `chat(prompt) -> Promise<string>`.
 */
export class GeminiProvider extends AIProvider {
  /**
   * @param {{ apiKey?: string }} [opts]
   */
  constructor(opts = {}) {
    super();
    const apiKey = opts.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("Missing GEMINI_API_KEY.");
    }
    this.apiKey = apiKey;
  }

  /**
   * @param {string} prompt
   * @returns {Promise<string>}
   */
  async chat(prompt) {
    const trimmed = typeof prompt === "string" ? prompt.trim() : "";
    if (!trimmed) return "Please provide a prompt.";

    try {
      const { GoogleGenAI } = await import("@google/genai");
      const ai = new GoogleGenAI({ apiKey: this.apiKey });

      const response = await ai.models.generateContent({
        model: aiConfig.model,
        contents: trimmed,
        config: {
          temperature: aiConfig.temperature,
          maxOutputTokens: aiConfig.maxTokens,
        },
      });

      const text = response?.text;
      if (!text || !text.trim()) {
        const finishReason = response?.candidates?.[0]?.finishReason;
        throw this._buildError("INVALID_RESPONSE", {
          detail: finishReason
            ? `Gemini returned empty text (finishReason=${finishReason}). Try increasing max tokens or switching GEMINI_MODEL.`
            : "Gemini returned empty text.",
          raw: this._safeMessage(response),
        });
      }

      return text.trim();
    } catch (err) {
      if (err && err.__aiFriendly) throw err;
      const parsed = this._parseGoogleError(err);
      const code = this._classifyError(parsed);
      console.error("[GeminiProvider] request failed:", {
        model: aiConfig.model,
        code,
        httpStatus: parsed.httpStatus,
        googleStatus: parsed.googleStatus,
        message: parsed.message,
      });
      throw this._buildError(code, {
        detail: parsed.message,
        raw: parsed.raw,
        httpStatus: parsed.httpStatus,
        googleStatus: parsed.googleStatus,
      });
    }
  }

  /** @param {unknown} err */
  _parseGoogleError(err) {
    const raw = this._safeMessage(err);
    let message = raw;
    let httpStatus = err?.status;
    let googleStatus;
    let googleCode;

    try {
      const payload = JSON.parse(raw);
      const apiError = payload?.error || payload;
      googleCode = apiError?.code;
      googleStatus = apiError?.status;
      message = apiError?.message || message;
      if (!httpStatus && typeof googleCode === "number") httpStatus = googleCode;
    } catch {
      // Keep raw message when the SDK does not return JSON.
    }

    return {
      raw,
      message,
      httpStatus,
      googleStatus,
      googleCode,
    };
  }

  /** @param {{ message: string, httpStatus?: number, googleStatus?: string, googleCode?: number }} parsed */
  _classifyError(parsed) {
    const msg = String(parsed.message || "").toLowerCase();
    const status = parsed.httpStatus;
    const googleStatus = String(parsed.googleStatus || "").toUpperCase();

    if (
      status === 401 ||
      status === 403 ||
      googleStatus === "UNAUTHENTICATED" ||
      googleStatus === "PERMISSION_DENIED" ||
      (msg.includes("api key") &&
        (msg.includes("invalid") || msg.includes("unauthorized") || msg.includes("permission")))
    ) {
      return "AUTH_INVALID";
    }

    if (
      status === 404 ||
      googleStatus === "NOT_FOUND" ||
      msg.includes("is not found") ||
      msg.includes("no longer available")
    ) {
      return "MODEL_NOT_FOUND";
    }

    if (
      status === 429 ||
      googleStatus === "RESOURCE_EXHAUSTED" ||
      msg.includes("quota") ||
      msg.includes("rate limit") ||
      msg.includes("resource exhausted")
    ) {
      return "QUOTA_EXCEEDED";
    }

    if (
      msg.includes("fetch") ||
      msg.includes("network") ||
      msg.includes("econnreset") ||
      msg.includes("etimedout")
    ) {
      return "NETWORK";
    }

    return "UNKNOWN";
  }

  /**
   * @param {"AUTH_INVALID"|"MODEL_NOT_FOUND"|"QUOTA_EXCEEDED"|"RATE_LIMITED"|"NETWORK"|"INVALID_RESPONSE"|"UNKNOWN"} code
   * @param {{ detail?: string, raw?: string, httpStatus?: number, googleStatus?: string }} meta
   */
  _buildError(code, meta = {}) {
    const model = aiConfig.model;
    const detail = meta.detail ? ` ${meta.detail}` : "";
    const messages = {
      AUTH_INVALID: `AI authentication failed. Check GEMINI_API_KEY in backend/.env.${detail}`,
      MODEL_NOT_FOUND: `Gemini model "${model}" is unavailable for this API key. Set GEMINI_MODEL in backend/.env (try gemini-flash-latest).${detail}`,
      QUOTA_EXCEEDED: `Gemini quota exceeded for this API key/project. Check billing or try again later.${detail}`,
      RATE_LIMITED: `AI is busy right now (rate limited). Please try again in a minute.${detail}`,
      NETWORK: `AI is temporarily unreachable due to a network issue. Please try again.${detail}`,
      INVALID_RESPONSE: `AI returned an invalid response.${detail}`,
      UNKNOWN: `AI request failed.${detail}`,
    };

    const error = new Error(messages[code] || messages.UNKNOWN);
    error.__aiFriendly = true;
    error.errorCode = code;
    error.errorDetail = meta.detail || "";
    error.httpStatus = meta.httpStatus;
    error.googleStatus = meta.googleStatus;
    error.rawError = meta.raw || "";
    return error;
  }

  /** @param {unknown} err */
  _safeMessage(err) {
    if (!err) return "";
    if (typeof err === "string") return err;
    if (err instanceof Error) return err.message || "";
    try {
      return JSON.stringify(err);
    } catch {
      return "";
    }
  }
}

export default GeminiProvider;
