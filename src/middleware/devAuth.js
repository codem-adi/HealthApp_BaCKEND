import mongoose from "mongoose";
import { User } from "../models/User.js";

// Fixed, well-known id so dev data stays consistent across restarts.
export const DEV_USER_ID = "000000000000000000000001";

/**
 * Per the SRS: "If NODE_ENV=development, bypass authentication and
 * auto-login with a dummy user." This creates that dummy user once so
 * downstream records (workout logs, diet logs, etc.) have a real user to
 * reference.
 */
export async function ensureDevUser() {
  if (process.env.NODE_ENV !== "development") return;

  const existing = await User.findById(DEV_USER_ID);
  if (existing) return;

  await User.create({
    _id: new mongoose.Types.ObjectId(DEV_USER_ID),
    name: "Dev User",
    email: "dev@fitai.local",
    phone: "+910000000000",
    onboardingComplete: true,
  });

  console.log("[devAuth] created dummy dev user:", DEV_USER_ID);
}
