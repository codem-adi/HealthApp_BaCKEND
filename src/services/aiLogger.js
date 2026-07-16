import { AILog } from "../models/AILog.js";
import aiConfig from "../config/ai.js";

/**
 * Persist every AI prompt/response for manual audit and debugging.
 */
export async function logAICall({
  userId,
  purpose,
  prompt,
  response = "",
  success = false,
  parsedJson,
  errorMessage,
  provider = aiConfig.provider,
}) {
  try {
    return await AILog.create({
      user: userId,
      purpose,
      provider,
      prompt,
      response,
      success,
      parsedJson,
      errorMessage,
    });
  } catch (err) {
    console.error("[aiLogger] failed to save log:", err?.message || err);
    return null;
  }
}
