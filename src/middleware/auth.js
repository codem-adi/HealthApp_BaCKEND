import jwt from "jsonwebtoken";
import { DEV_USER_ID } from "./devAuth.js";

/**
 * Auth gate for all protected routes.
 *
 * - If a valid Bearer JWT is present, use that user (dev + production).
 * - Development fallback: when no token is sent, inject the dummy DEV user
 *   so local API testing still works without logging in.
 */
export function authRequired(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (token) {
    try {
      const secret = process.env.JWT_SECRET;
      if (!secret) throw new Error("JWT_SECRET not configured");
      const payload = jwt.verify(token, secret);
      req.user = { id: payload.sub };
      return next();
    } catch {
      if (process.env.NODE_ENV === "development") {
        // Fall through to dev user only when token is bad in development.
      } else {
        return res.status(401).json({ success: false, message: "Invalid or expired token." });
      }
    }
  }

  if (process.env.NODE_ENV === "development") {
    req.user = { id: DEV_USER_ID, dev: true };
    return next();
  }

  return res.status(401).json({ success: false, message: "Missing authorization token." });
}
