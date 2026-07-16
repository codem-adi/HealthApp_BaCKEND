import mongoose from "mongoose";

/**
 * Simple liveness probe — process is up (no DB required).
 * Use for Render / load balancer health checks.
 */
export function health(req, res) {
  res.json({
    success: true,
    status: "ok",
    running: true,
    service: "fitai-backend",
    env: process.env.NODE_ENV || "development",
    message: "FitAI backend is running",
    timestamp: new Date().toISOString(),
  });
}

/**
 * Readiness probe — DB + optional AI config.
 * AI is optional; app works for login, tracking, and reminders without it.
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
