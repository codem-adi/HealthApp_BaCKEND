import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { User } from "../../models/User.js";
import { OtpToken } from "../../models/OtpToken.js";
import { generateOtp, hashOtp, compareOtp, OTP_TTL_MS } from "./otp.util.js";
import { sendOtpEmail } from "./mail.util.js";

function signToken(user) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET not configured");
  return jwt.sign({ sub: user._id.toString() }, secret, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });
}

function publicUser(user) {
  if (!user) return null;
  const obj = user.toObject ? user.toObject() : user;
  return {
    _id: obj._id,
    name: obj.name || "",
    email: obj.email || "",
    phone: obj.phone || "",
    emailVerified: Boolean(obj.emailVerified),
    onboardingComplete: Boolean(obj.onboardingComplete),
    createdAt: obj.createdAt,
  };
}

function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

async function issueEmailOtp(email, purpose) {
  const otp = generateOtp();
  const codeHash = await hashOtp(otp);
  await OtpToken.create({
    email,
    purpose,
    codeHash,
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
  });
  await sendOtpEmail(email, otp, purpose);
  return otp;
}

function otpResponse(otp) {
  const response = { success: true, message: "OTP sent to your email." };
  if (process.env.NODE_ENV !== "production") {
    response.devOtp = otp;
  }
  return response;
}

/** Sign up with name, email, password — then email OTP to verify. */
export async function signup(req, res) {
  const name = String(req.body?.name || "").trim();
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password || "");

  if (!name) {
    return res.status(400).json({ success: false, message: "name is required." });
  }
  if (!email || !email.includes("@")) {
    return res.status(400).json({ success: false, message: "A valid email is required." });
  }
  if (password.length < 6) {
    return res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  let user = await User.findOne({ email });

  if (user?.emailVerified && user?.passwordHash) {
    return res.status(409).json({
      success: false,
      message: "An account with this email already exists. Please log in.",
    });
  }

  if (user) {
    user.name = name;
    user.passwordHash = passwordHash;
    user.emailVerified = false;
    await user.save();
  } else {
    user = await User.create({
      name,
      email,
      passwordHash,
      emailVerified: false,
    });
  }

  const otp = await issueEmailOtp(email, "signup");
  res.status(201).json({
    ...otpResponse(otp),
    email,
    name: user.name,
    needsOtp: true,
  });
}

/** Email + password login. */
export async function login(req, res) {
  const email = normalizeEmail(req.body?.email);
  const password = String(req.body?.password || "");

  if (!email || !password) {
    return res.status(400).json({ success: false, message: "email and password are required." });
  }

  const user = await User.findOne({ email });
  if (!user?.passwordHash) {
    return res.status(401).json({ success: false, message: "Invalid email or password." });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    return res.status(401).json({ success: false, message: "Invalid email or password." });
  }

  if (!user.emailVerified) {
    const otp = await issueEmailOtp(email, "verify");
    return res.status(403).json({
      success: false,
      needsOtp: true,
      email,
      message: "Please verify your email with the OTP we just sent.",
      ...(process.env.NODE_ENV !== "production" ? { devOtp: otp } : {}),
    });
  }

  const token = signToken(user);
  res.json({ success: true, token, user: publicUser(user) });
}

/** Request OTP to email (login or resend). */
export async function requestOtp(req, res) {
  const email = normalizeEmail(req.body?.email);
  const phone = String(req.body?.phone || "").trim();
  const purpose = String(req.body?.purpose || "login");

  // Email OTP (primary)
  if (email) {
    if (!email.includes("@")) {
      return res.status(400).json({ success: false, message: "A valid email is required." });
    }

    if (purpose === "login") {
      const user = await User.findOne({ email });
      if (!user) {
        return res.status(404).json({ success: false, message: "No account found for this email. Please sign up." });
      }
    }

    const otp = await issueEmailOtp(email, purpose === "signup" ? "signup" : purpose === "verify" ? "verify" : "login");
    return res.json({ ...otpResponse(otp), email });
  }

  // Legacy phone OTP
  if (!phone) {
    return res.status(400).json({ success: false, message: "email is required." });
  }

  const otp = generateOtp();
  const codeHash = await hashOtp(otp);
  await OtpToken.create({
    phone,
    purpose: "login",
    codeHash,
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
  });
  console.log(`[auth] OTP for phone ${phone}: ${otp}`);
  return res.json(otpResponse(otp));
}

/** Verify email (or phone) OTP and issue JWT. */
export async function verifyOtp(req, res) {
  const email = normalizeEmail(req.body?.email);
  const phone = String(req.body?.phone || "").trim();
  const otp = String(req.body?.otp || "").trim();
  const name = String(req.body?.name || "").trim();

  if (!otp) {
    return res.status(400).json({ success: false, message: "otp is required." });
  }
  if (!email && !phone) {
    return res.status(400).json({ success: false, message: "email is required." });
  }

  const query = email
    ? { email, consumed: false }
    : { phone, consumed: false };

  const tokenDoc = await OtpToken.findOne(query).sort({ createdAt: -1 });
  if (!tokenDoc || tokenDoc.expiresAt < new Date()) {
    return res.status(400).json({
      success: false,
      message: "OTP expired or not found. Please request a new one.",
    });
  }

  const isValid = await compareOtp(otp, tokenDoc.codeHash);
  if (!isValid) {
    return res.status(400).json({ success: false, message: "Incorrect OTP." });
  }

  tokenDoc.consumed = true;
  await tokenDoc.save();

  let user;
  if (email) {
    user = await User.findOne({ email });
    if (!user) {
      user = await User.create({
        email,
        name: name || "",
        emailVerified: true,
      });
    } else {
      user.emailVerified = true;
      if (name && !user.name) user.name = name;
      await user.save();
    }
  } else {
    user = await User.findOne({ phone });
    if (!user) {
      user = await User.create({ phone, name: name || "" });
    }
  }

  const jwtToken = signToken(user);
  res.json({ success: true, token: jwtToken, user: publicUser(user) });
}

export async function me(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) {
    return res.status(404).json({ success: false, message: "User not found." });
  }
  res.json({ success: true, user: publicUser(user) });
}
