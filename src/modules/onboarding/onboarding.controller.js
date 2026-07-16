import { HealthProfile } from "../../models/HealthProfile.js";
import { Goal } from "../../models/Goal.js";
import { User } from "../../models/User.js";
import { generateUserPlan } from "../plans/plan.service.js";
import { upsertDailyWeight } from "../../services/weightService.js";

export async function saveProfile(req, res) {
  const { heightCm, weightKg, age, gender, activityLevel, conditions, dietAvoids, dietPreference } =
    req.body || {};

  const update = { heightCm, weightKg, age, gender, activityLevel, conditions, dietAvoids };
  if (["veg", "nonveg", "both"].includes(dietPreference)) {
    update.dietPreference = dietPreference;
  }

  const profile = await HealthProfile.findOneAndUpdate({ user: req.user.id }, update, {
    upsert: true,
    new: true,
    setDefaultsOnInsert: true,
  });

  if (weightKg) {
    try {
      await upsertDailyWeight(req.user.id, {
        weightKg: Number(weightKg),
        source: "onboarding",
        date: new Date(),
      });
    } catch (err) {
      console.error("[onboarding] weight upsert failed:", err?.message || err);
    }
  }

  res.json({ success: true, profile });
}

export async function saveGoal(req, res) {
  const { type, targetWeightKg, targetDate } = req.body || {};
  if (!type) {
    return res.status(400).json({ success: false, message: "type is required." });
  }

  const goal = await Goal.create({
    user: req.user.id,
    type,
    targetWeightKg,
    targetDate,
  });

  await User.findByIdAndUpdate(req.user.id, { onboardingComplete: true });

  let planResult = null;
  try {
    planResult = await generateUserPlan(req.user.id);
  } catch (err) {
    console.error("[onboarding] plan generation failed:", err?.message || err);
  }

  res.status(201).json({
    success: true,
    goal,
    plan: planResult?.success ? planResult.plan : null,
    planProvider: planResult?.provider,
  });
}

export async function status(req, res) {
  const [profile, activeGoal, user] = await Promise.all([
    HealthProfile.findOne({ user: req.user.id }),
    Goal.findOne({ user: req.user.id, status: "active" }).sort({ createdAt: -1 }),
    User.findById(req.user.id),
  ]);

  res.json({
    success: true,
    onboardingComplete: Boolean(user?.onboardingComplete),
    hasProfile: Boolean(profile),
    hasGoal: Boolean(activeGoal),
    profile,
    goal: activeGoal,
  });
}
