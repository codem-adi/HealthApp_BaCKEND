import {
  generateUserPlan,
  getActiveUserPlan,
  getTodayBundle,
  generateProfileScore,
  canGenerateProfileScore,
} from "./plan.service.js";
import { AILog } from "../../models/AILog.js";

export async function generatePlan(req, res) {
  const result = await generateUserPlan(req.user.id);
  if (!result.success) {
    return res.status(400).json(result);
  }
  res.status(201).json({ success: true, plan: result.plan, provider: result.provider });
}

export async function currentPlan(req, res) {
  const plan = await getActiveUserPlan(req.user.id);
  res.json({ success: true, plan });
}

export async function todayPlan(req, res) {
  const location = String(req.query.location || "home").toLowerCase();
  const dietChoice = String(req.query.diet || "veg").toLowerCase();
  const plan = await getActiveUserPlan(req.user.id);
  if (!plan) {
    return res.json({
      success: true,
      plan: null,
      today: null,
      message: "No saved plan yet. Complete onboarding to generate your plan.",
    });
  }

  const today = getTodayBundle(plan, location, dietChoice);
  res.json({ success: true, plan: { _id: plan._id, provider: plan.provider, summary: plan.summary }, today });
}

export async function profileScore(req, res) {
  const result = await generateProfileScore(req.user.id);
  if (!result.success) {
    return res.status(result.daysUntilNext != null ? 429 : 400).json(result);
  }
  res.json({
    success: true,
    provider: result.provider,
    profileScore: result.profileScore,
    stats: result.stats,
  });
}

export async function profileScoreStatus(req, res) {
  const plan = await getActiveUserPlan(req.user.id);
  const eligibility = canGenerateProfileScore(plan);
  const latest = plan?.profileScores?.length ? plan.profileScores[plan.profileScores.length - 1] : null;

  res.json({
    success: true,
    canGenerate: eligibility.allowed,
    daysUntilNext: eligibility.daysUntilNext || 0,
    message: eligibility.reason,
    latestScore: latest,
    lastProfileScoreAt: plan?.lastProfileScoreAt,
  });
}

/** @deprecated use profileScore */
export async function syncProgress(req, res) {
  return profileScore(req, res);
}

/** @deprecated use profileScoreStatus */
export async function progressStatus(req, res) {
  return profileScoreStatus(req, res);
}

export async function listAILogs(req, res) {
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const logs = await AILog.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(limit);
  res.json({ success: true, logs });
}
