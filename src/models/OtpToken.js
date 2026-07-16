import mongoose from "mongoose";

const otpTokenSchema = new mongoose.Schema(
  {
    email: { type: String, trim: true, lowercase: true, index: true },
    phone: { type: String, trim: true, index: true },
    purpose: { type: String, enum: ["signup", "login", "verify"], default: "login" },
    codeHash: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    consumed: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const OtpToken = mongoose.model("OtpToken", otpTokenSchema);
export default OtpToken;
