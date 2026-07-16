/**
 * Email delivery for OTP.
 * - Without SMTP_* env: logs OTP to server console (dev-friendly).
 * - With SMTP configured: sends via nodemailer.
 */
export async function sendOtpEmail(email, otp, purpose = "login") {
  const to = String(email || "").trim().toLowerCase();
  if (!to) throw new Error("email is required for OTP delivery.");

  const subject =
    purpose === "signup" ? "FitAI — verify your email" : "FitAI — your login code";
  const text =
    `Your FitAI verification code is ${otp}.\n\n` +
    `It expires in 5 minutes. If you did not request this, ignore this email.`;

  const host = process.env.SMTP_HOST;
  if (!host) {
    console.log(`[auth] OTP email → ${to} (${purpose}): ${otp}`);
    return { delivered: false, mode: "console" };
  }

  const nodemailer = await import("nodemailer");
  const transporter = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || "false") === "true",
    auth: process.env.SMTP_USER
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        }
      : undefined,
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER || "noreply@fitai.app",
    to,
    subject,
    text,
  });

  return { delivered: true, mode: "smtp" };
}
