// Central configuration for the AI module.
// Every provider and service reads settings from here instead of using
// process.env directly, so behavior stays consistent across the app.
export default {
  provider: process.env.AI_PROVIDER || "gemini",
  // gemini-2.5-flash is not available to all API keys; override via GEMINI_MODEL in .env
  model: process.env.GEMINI_MODEL || "gemini-flash-latest",
  temperature: 0.2,
  maxTokens: 1024,
};
