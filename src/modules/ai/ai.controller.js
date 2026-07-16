import { AIService } from "../../ai/index.js";
import { AIConversation } from "../../models/AIConversation.js";
import { logAICall } from "../../services/aiLogger.js";
import { buildUserContextForAI } from "../plans/plan.service.js";

const aiService = new AIService();

const SYSTEM_PREAMBLE =
  "You are FitAI, a friendly and knowledgeable fitness and nutrition coach for an Indian audience. " +
  "Use the customer's full profile context to personalize advice about progress, workouts, diet, and weight. " +
  "Give safe, practical, encouraging advice. Keep answers concise. " +
  "You are not a doctor — for medical concerns, recommend seeing a professional.";

export async function chat(req, res) {
  const message = (req.body?.message || "").trim();
  if (!message) {
    return res.status(400).json({ success: false, message: "message is required." });
  }

  let conversation = await AIConversation.findOne({ user: req.user.id });
  if (!conversation) {
    conversation = new AIConversation({ user: req.user.id, messages: [] });
  }

  const recentHistory = conversation.messages
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Coach"}: ${m.content}`)
    .join("\n");

  let profileContext = "";
  try {
    const context = await buildUserContextForAI(req.user.id);
    profileContext = `Customer full profile context (JSON):\n${JSON.stringify(context, null, 2)}`;
  } catch (err) {
    console.error("[ai.chat] failed to load profile context:", err?.message || err);
  }

  const prompt = [SYSTEM_PREAMBLE, profileContext, recentHistory, `User: ${message}`]
    .filter(Boolean)
    .join("\n\n");

  const result = await aiService.chat(prompt);

  await logAICall({
    userId: req.user.id,
    purpose: "coach_chat",
    prompt,
    response: result.answer || "",
    success: result.success,
    errorMessage: result.success
      ? undefined
      : [result.errorCode, result.errorDetail].filter(Boolean).join(": ") || result.answer,
  });

  conversation.messages.push({ role: "user", content: message });
  if (result.success) {
    conversation.messages.push({ role: "assistant", content: result.answer });
  }
  await conversation.save();

  res.json(result);
}

export async function history(req, res) {
  const conversation = await AIConversation.findOne({ user: req.user.id });
  res.json({ success: true, messages: conversation?.messages || [] });
}

export async function status(req, res) {
  const provider = process.env.AI_PROVIDER || "gemini";
  const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const configured = Boolean(process.env.GEMINI_API_KEY);
  const probePrompt = "Reply with exactly: OK";

  if (!configured) {
    return res.json({
      success: true,
      connected: false,
      configured: false,
      provider,
      model,
      errorCode: "NOT_CONFIGURED",
      message: "AI not configured. Add GEMINI_API_KEY on the server.",
    });
  }

  const result = await aiService.chat(probePrompt);
  const connected = result.success;

  await logAICall({
    userId: req.user.id,
    purpose: "other",
    prompt: `[ai_status_probe] ${probePrompt}`,
    response: result.answer || "",
    success: connected,
    errorMessage: connected
      ? undefined
      : [result.errorCode, result.errorDetail].filter(Boolean).join(": ") || result.answer,
  });

  res.json({
    success: true,
    connected,
    configured: true,
    provider,
    model: result.model || model,
    errorCode: connected ? undefined : result.errorCode,
    errorDetail: connected ? undefined : result.errorDetail,
    message: connected
      ? `AI coach online (${provider} · ${result.model || model})`
      : result.answer,
  });
}
