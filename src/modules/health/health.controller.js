import { HealthProfile } from "../../models/HealthProfile.js";

const ACTIVITY_MULTIPLIERS = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export async function analysis(req, res) {
  const profile = await HealthProfile.findOne({ user: req.user.id });
  if (!profile || !profile.heightCm || !profile.weightKg || !profile.age) {
    return res.status(400).json({
      success: false,
      message: "Complete your health profile (height, weight, age) first.",
    });
  }

  const heightM = profile.heightCm / 100;
  const bmi = Number((profile.weightKg / (heightM * heightM)).toFixed(1));

  // Mifflin-St Jeor BMR
  const genderOffset = profile.gender === "male" ? 5 : profile.gender === "female" ? -161 : -78;
  const bmr = Math.round(10 * profile.weightKg + 6.25 * profile.heightCm - 5 * profile.age + genderOffset);

  const multiplier = ACTIVITY_MULTIPLIERS[profile.activityLevel] || 1.55;
  const tdee = Math.round(bmr * multiplier);

  let bmiCategory = "normal";
  if (bmi < 18.5) bmiCategory = "underweight";
  else if (bmi >= 25 && bmi < 30) bmiCategory = "overweight";
  else if (bmi >= 30) bmiCategory = "obese";

  res.json({
    success: true,
    bmi,
    bmiCategory,
    bmr,
    tdee,
    activityLevel: profile.activityLevel,
  });
}

export async function logMetrics(req, res) {
  const { weightKg } = req.body || {};
  if (typeof weightKg !== "number") {
    return res.status(400).json({ success: false, message: "weightKg (number) is required." });
  }

  const profile = await HealthProfile.findOneAndUpdate(
    { user: req.user.id },
    { weightKg },
    { upsert: true, new: true }
  );

  res.json({ success: true, profile });
}
