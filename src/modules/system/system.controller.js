import mongoose from "mongoose";

/**
 * Liveness + readiness for the mobile app boot screen.
 * AI is optional — app works for login, tracking, and reminders without it.
 */
export async function ready(req, res) {
  const dbUp = mongoose.connection.readyState === 1;
  const aiConfigured = Boolean(process.env.GEMINI_API_KEY);
  const status = dbUp ? "ok" : "degraded";

  res.json({
    success: true,
    status,
    running: true,
    db: dbUp ? "up" : "down",
    aiConfigured,
    aiRequired: false,
    message: dbUp
      ? "FitAI backend is ready. Tracking works with or without AI."
      : "Backend is up but database is not connected.",
    timestamp: new Date().toISOString(),
  });
}
