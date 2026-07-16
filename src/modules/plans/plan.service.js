import { AIService } from "../../ai/index.js";
import { HealthProfile } from "../../models/HealthProfile.js";
import { Goal } from "../../models/Goal.js";
import { UserPlan } from "../../models/UserPlan.js";
import { WorkoutLog } from "../../models/WorkoutLog.js";
import { DietLog } from "../../models/DietLog.js";
import { WaterLog } from "../../models/WaterLog.js";
import { WeightLog } from "../../models/WeightLog.js";
import { logAICall } from "../../services/aiLogger.js";
import { dedupeWeightsByDay } from "../../services/weightService.js";
import { safeJsonExtract } from "../../utils/safeJsonExtract.js";

const aiService = new AIService();

export const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const REST_DAYS = new Set(["sunday"]);
const PROFILE_SCORE_INTERVAL_DAYS = 15;

const LOCATION_EXERCISES = {
  home: ["Push-Ups", "Squat", "Plank", "Lunges", "Bicycle Crunches", "Mountain Climbers"],
  gym: ["Bench Press", "Lat Pulldown", "Leg Press", "Overhead Press", "Bicep Curls", "Hamstring Curl"],
  ground: ["Treadmill Run", "Walking Lunges", "Push-Ups", "Bicycle Crunches", "Jumping Jacks", "High Knees"],
};

const EXERCISE_ALTERNATIVES = {
  "Bench Press": [
    { name: "Push-Ups", reason: "No bench or barbell available" },
    { name: "Dumbbell Chest Press", reason: "Barbell rack busy" },
  ],
  "Lat Pulldown": [
    { name: "Pull-Ups", reason: "Lat machine unavailable" },
    { name: "Bent-Over Row", reason: "Prefer free weights" },
  ],
  "Leg Press": [
    { name: "Squat", reason: "Leg press machine busy" },
    { name: "Goblet Squat", reason: "No leg press access" },
  ],
  "Treadmill Run": [
    { name: "High Knees", reason: "No treadmill" },
    { name: "Jumping Jacks", reason: "Outdoor run not possible" },
  ],
  "Pull-Ups": [
    { name: "Lat Pulldown", reason: "No pull-up bar" },
    { name: "Bent-Over Row", reason: "Cannot do pull-ups yet" },
  ],
  Squat: [
    { name: "Goblet Squat", reason: "Barbell unavailable" },
    { name: "Lunges", reason: "Lower back discomfort with squat" },
  ],
  "Overhead Press": [
    { name: "Pike Push-Ups", reason: "No shoulder press equipment" },
    { name: "Lateral Raises", reason: "Prefer lighter dumbbells" },
  ],
};

export const PLAN_RESPONSE_SCHEMA = {
  planDurationWeeks: "number",
  planDurationNote: "string",
  summary: "string",
  dietPlan: {
    dailyCaloriesTarget: "number",
    hydrationLiters: "number",
    notes: "string",
    weeklyMeals: [
      {
        day: "monday|...|sunday",
        dailyCaloriesTarget: "number",
        notes: "string",
        veg: [{ name: "Breakfast|Lunch|Dinner|Snack", items: ["food"], caloriesApprox: "number" }],
        nonveg: [{ name: "Breakfast|Lunch|Dinner|Snack", items: ["food"], caloriesApprox: "number" }],
      },
    ],
  },
  activityPlan: {
    weeklySchedule: [
      {
        day: "monday|...|sunday",
        isRestDay: "boolean",
        focus: "string",
        notes: "string",
        locationOptions: {
          home: { focus: "string", exercises: [{ name: "string", sets: "number", reps: "number", durationMinutes: "number", restSeconds: "number", alternatives: [{ name: "string", reason: "string" }] }] },
          gym: { focus: "string", exercises: "same" },
          ground: { focus: "string", exercises: "same" },
        },
      },
    ],
  },
};

function normalizeExercise(exercise) {
  return {
    name: String(exercise?.name || "").trim(),
    sets: Number(exercise?.sets || 0),
    reps: Number(exercise?.reps || 0),
    durationMinutes: Number(exercise?.durationMinutes || 0),
    restSeconds: Number(exercise?.restSeconds || 60),
  };
}

function normalizeAlternative(alt, fallbackExercise) {
  return {
    name: String(alt?.name || "").trim(),
    reason: String(alt?.reason || "Alternative option"),
    sets: Number(alt?.sets ?? fallbackExercise?.sets ?? 0),
    reps: Number(alt?.reps ?? fallbackExercise?.reps ?? 0),
    durationMinutes: Number(alt?.durationMinutes ?? fallbackExercise?.durationMinutes ?? 0),
    restSeconds: Number(alt?.restSeconds ?? fallbackExercise?.restSeconds ?? 60),
  };
}

function attachDefaultAlternatives(exercise) {
  const base = normalizeExercise(exercise);
  const defaults = EXERCISE_ALTERNATIVES[base.name] || [];
  const fromAi = (Array.isArray(exercise?.alternatives) ? exercise.alternatives : []).map((a) =>
    normalizeAlternative(a, base)
  );
  const merged = fromAi.length
    ? fromAi
    : defaults.map((a) => normalizeAlternative({ ...a, sets: base.sets, reps: base.reps }, base));
  return { ...base, alternatives: merged.filter((a) => a.name) };
}

function buildDayExercises(location, goalType, activityLevel, count = 5) {
  const pool = LOCATION_EXERCISES[location] || LOCATION_EXERCISES.home;
  const repsBase =
    activityLevel === "sedentary" ? 8 : activityLevel === "light" ? 10 : activityLevel === "moderate" ? 12 : 15;
  const setsBase =
    activityLevel === "sedentary" ? 2 : activityLevel === "light" ? 3 : activityLevel === "moderate" ? 3 : 4;

  return pool.slice(0, count).map((name, idx) => {
    const isCardio = ["Treadmill Run", "Jumping Jacks", "High Knees"].includes(name);
    const base =
      isCardio || (location === "ground" && idx === 0)
        ? { name, sets: setsBase, reps: 0, durationMinutes: goalType === "endurance" ? 15 : 10, restSeconds: 45 }
        : { name, sets: setsBase, reps: repsBase, durationMinutes: 0, restSeconds: 60 };
    return attachDefaultAlternatives(base);
  });
}

function buildLocationOptions(goalType, activityLevel) {
  return {
    home: { focus: "Bodyweight strength & core", exercises: buildDayExercises("home", goalType, activityLevel) },
    gym: { focus: "Equipment-based strength", exercises: buildDayExercises("gym", goalType, activityLevel) },
    ground: {
      focus: "Outdoor cardio & calisthenics",
      exercises: buildDayExercises("ground", goalType, activityLevel),
    },
  };
}

function normalizeMeals(list, fallback) {
  if (!Array.isArray(list) || !list.length) return fallback;
  return list.map((m) => ({
    name: String(m?.name || "Meal"),
    items: Array.isArray(m?.items) ? m.items.map(String) : [],
    caloriesApprox: Number(m?.caloriesApprox || 0),
  }));
}

function buildStaticDayDiet(day, profile, goal) {
  const avoidNote = profile?.dietAvoids?.length ? `Avoid: ${profile.dietAvoids.join(", ")}.` : "";
  const baseCalories =
    goal?.type === "weight_loss" ? 1800 : goal?.type === "muscle_gain" ? 2400 : 2000;

  const veg = [
    { name: "Breakfast", items: ["Oats with banana", "Sprouts salad", "Green tea"], caloriesApprox: 400 },
    { name: "Lunch", items: ["Dal + brown rice", "Mixed vegetable sabzi", "Salad"], caloriesApprox: 620 },
    { name: "Dinner", items: ["Paneer or tofu stir-fry", "Roti (2)", "Sauteed vegetables"], caloriesApprox: 520 },
    { name: "Snack", items: ["Roasted chana", "Fruit"], caloriesApprox: 180 },
  ];
  const nonveg = [
    { name: "Breakfast", items: ["Egg omelette", "Multigrain toast", "Black coffee"], caloriesApprox: 420 },
    { name: "Lunch", items: ["Chicken curry or fish", "Brown rice", "Salad"], caloriesApprox: 650 },
    { name: "Dinner", items: ["Grilled chicken / fish", "Roti (2)", "Vegetables"], caloriesApprox: 550 },
    { name: "Snack", items: ["Boiled eggs", "Fruit"], caloriesApprox: 200 },
  ];

  return {
    day,
    dailyCaloriesTarget: baseCalories,
    notes: avoidNote,
    veg,
    nonveg,
    meals: profile?.dietPreference === "nonveg" ? nonveg : veg,
  };
}

export function buildStaticFullPlan(profile, goal) {
  const goalType = goal?.type || "maintenance";
  const activityLevel = profile?.activityLevel || "moderate";

  const weeklySchedule = DAYS.map((day) => {
    const isRestDay = REST_DAYS.has(day);
    const locationOptions = buildLocationOptions(goalType, activityLevel);
    return {
      day,
      isRestDay,
      focus: isRestDay ? "Rest & recovery" : "Training day — pick Home, Gym, or Ground today",
      notes: isRestDay
        ? "Full rest day. Light walking and stretching only."
        : "Choose where you can train today so you don't skip the session.",
      locationOptions: isRestDay
        ? {
            home: { focus: "Active recovery", exercises: [] },
            gym: { focus: "Light mobility", exercises: [] },
            ground: { focus: "Easy walk 20 min", exercises: [] },
          }
        : locationOptions,
    };
  });

  const weeklyMeals = DAYS.map((day) => buildStaticDayDiet(day, profile, goal));
  const avoidNote = profile?.dietAvoids?.length
    ? `Avoid: ${profile.dietAvoids.join(", ")}.`
    : "No specific food restrictions noted.";

  return {
    planDurationWeeks: 6,
    planDurationNote:
      "Follow this plan for about 6 weeks. Reassess with a profile score every 15 days.",
    summary: `A ${goalType.replace("_", " ")} plan with home/gym/ground workout options and both veg & nonveg daily meals.`,
    dietPlan: {
      dailyCaloriesTarget: weeklyMeals[0]?.dailyCaloriesTarget || 2000,
      hydrationLiters: 2.5,
      notes: avoidNote,
      weeklyMeals,
      meals: weeklyMeals[0]?.meals || [],
    },
    activityPlan: { weeklySchedule },
  };
}

function normalizeLocationBlock(raw, fallback) {
  if (!raw || typeof raw !== "object") return fallback;
  const exercises = (Array.isArray(raw.exercises) ? raw.exercises : [])
    .map(attachDefaultAlternatives)
    .filter((e) => e.name)
    .slice(0, 6);
  return {
    focus: String(raw.focus || fallback?.focus || ""),
    exercises: exercises.length ? exercises : fallback?.exercises || [],
  };
}

function normalizeDaySchedule(raw, profile, goal, fallbackDay) {
  const day = String(raw?.day || fallbackDay?.day || "").toLowerCase();
  const isRestDay = Boolean(raw?.isRestDay ?? fallbackDay?.isRestDay ?? REST_DAYS.has(day));
  const fallbackOptions = fallbackDay?.locationOptions || buildLocationOptions(goal?.type, profile?.activityLevel);
  const locationOptions = {
    home: normalizeLocationBlock(raw?.locationOptions?.home, fallbackOptions.home),
    gym: normalizeLocationBlock(raw?.locationOptions?.gym, fallbackOptions.gym),
    ground: normalizeLocationBlock(raw?.locationOptions?.ground, fallbackOptions.ground),
  };

  return {
    day,
    isRestDay,
    focus: String(raw?.focus || (isRestDay ? "Rest & recovery" : "Training day")),
    notes: String(raw?.notes || fallbackDay?.notes || ""),
    locationOptions,
  };
}

function normalizeWeeklyMeals(raw, profile, goal, fallback) {
  if (!Array.isArray(raw) || !raw.length) return fallback.dietPlan.weeklyMeals;
  return raw
    .map((dayMeal) => {
      const day = String(dayMeal?.day || "").toLowerCase();
      const fb = fallback.dietPlan.weeklyMeals.find((d) => d.day === day) || buildStaticDayDiet(day, profile, goal);
      const legacyMeals = normalizeMeals(dayMeal?.meals, []);
      const veg = normalizeMeals(dayMeal?.veg, legacyMeals.length ? legacyMeals : fb.veg);
      const nonveg = normalizeMeals(dayMeal?.nonveg, legacyMeals.length ? legacyMeals : fb.nonveg);
      return {
        day,
        dailyCaloriesTarget: Number(dayMeal?.dailyCaloriesTarget || fb.dailyCaloriesTarget),
        notes: String(dayMeal?.notes || fb.notes || ""),
        veg,
        nonveg,
        meals: profile?.dietPreference === "nonveg" ? nonveg : veg,
      };
    })
    .filter((d) => DAYS.includes(d.day));
}

function normalizePlanPayload(raw, profile, goal) {
  const fallback = buildStaticFullPlan(profile, goal);
  if (!raw || typeof raw !== "object") return fallback;

  const weeklySchedule = Array.isArray(raw?.activityPlan?.weeklySchedule)
    ? raw.activityPlan.weeklySchedule
        .map((day, idx) => normalizeDaySchedule(day, profile, goal, fallback.activityPlan.weeklySchedule[idx]))
        .filter((d) => DAYS.includes(d.day))
    : fallback.activityPlan.weeklySchedule;

  const weeklyMeals = normalizeWeeklyMeals(raw?.dietPlan?.weeklyMeals, profile, goal, fallback);

  return {
    planDurationWeeks: Number(raw?.planDurationWeeks || fallback.planDurationWeeks),
    planDurationNote: String(raw?.planDurationNote || fallback.planDurationNote),
    summary: String(raw?.summary || fallback.summary),
    dietPlan: {
      dailyCaloriesTarget: Number(raw?.dietPlan?.dailyCaloriesTarget || fallback.dietPlan.dailyCaloriesTarget),
      hydrationLiters: Number(raw?.dietPlan?.hydrationLiters || fallback.dietPlan.hydrationLiters),
      notes: String(raw?.dietPlan?.notes || fallback.dietPlan.notes),
      weeklyMeals: weeklyMeals.length ? weeklyMeals : fallback.dietPlan.weeklyMeals,
      meals: weeklyMeals[0]?.meals || fallback.dietPlan.meals,
    },
    activityPlan: {
      weeklySchedule: weeklySchedule.length ? weeklySchedule : fallback.activityPlan.weeklySchedule,
    },
  };
}

function buildPlanPrompt(profile, goal) {
  const dietAvoids = profile?.dietAvoids?.length ? profile.dietAvoids.join(", ") : "none";
  return (
    "You are FitAI, a fitness and nutrition coach for an Indian audience.\n" +
    "Return ONLY valid JSON matching this exact shape (no markdown):\n" +
    JSON.stringify(PLAN_RESPONSE_SCHEMA, null, 2) +
    "\n\nUser profile:\n" +
    `- Goal: ${goal?.type || "maintenance"}\n` +
    `- Activity level: ${profile?.activityLevel || "moderate"}\n` +
    `- Height: ${profile?.heightCm} cm, Weight: ${profile?.weightKg} kg, Age: ${profile?.age}, Gender: ${profile?.gender}\n` +
    `- Diet preference (setup): ${profile?.dietPreference || "both"}\n` +
    `- Foods to avoid: ${dietAvoids}\n\n` +
    "Rules:\n" +
    "- Create ALL 7 days.\n" +
    "- Include at least 1 rest day (isRestDay=true, empty exercises).\n" +
    "- For EVERY training day provide locationOptions for home, gym, AND ground (user picks on the day).\n" +
    "- Each exercise must include 1-2 alternatives with reason.\n" +
    "- For EVERY day provide BOTH veg and nonveg meal sets (user picks on the day).\n" +
    "- Respect foods to avoid in both meal sets.\n"
  );
}

export async function generateUserPlan(userId) {
  const [profile, goal] = await Promise.all([
    HealthProfile.findOne({ user: userId }),
    Goal.findOne({ user: userId, status: "active" }).sort({ createdAt: -1 }),
  ]);

  if (!profile || !goal) {
    return { success: false, message: "Complete onboarding (profile + goal) before generating a plan." };
  }

  const prompt = buildPlanPrompt(profile, goal);
  let provider = "static";
  let planPayload = buildStaticFullPlan(profile, goal);
  let aiLog = null;

  if (process.env.GEMINI_API_KEY) {
    const result = await aiService.chat(prompt);
    const parsed = result.success ? safeJsonExtract(result.answer) : null;
    planPayload = normalizePlanPayload(parsed, profile, goal);

    aiLog = await logAICall({
      userId,
      purpose: "plan_generation",
      prompt,
      response: result.answer || "",
      success: result.success && Boolean(parsed),
      parsedJson: parsed,
      errorMessage: result.success
        ? parsed
          ? undefined
          : "Failed to parse JSON from AI response"
        : [result.errorCode, result.errorDetail].filter(Boolean).join(": ") || result.answer,
    });

    provider = result.success && parsed ? "gemini" : "static_fallback";
  } else {
    aiLog = await logAICall({
      userId,
      purpose: "plan_generation",
      prompt,
      response: JSON.stringify(planPayload),
      success: true,
      parsedJson: planPayload,
      errorMessage: "GEMINI_API_KEY not set — used static plan",
    });
  }

  await UserPlan.updateMany({ user: userId, status: "active" }, { status: "archived" });

  const plan = await UserPlan.create({
    user: userId,
    status: "active",
    provider,
    ...planPayload,
    sourceProfileSnapshot: {
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
      age: profile.age,
      gender: profile.gender,
      activityLevel: profile.activityLevel,
      dietAvoids: profile.dietAvoids,
      dietPreference: profile.dietPreference,
      goalType: goal.type,
    },
    aiLog: aiLog?._id,
  });

  return { success: true, plan, provider };
}

export async function getActiveUserPlan(userId) {
  return UserPlan.findOne({ user: userId, status: "active" }).sort({ createdAt: -1 });
}

export function getDayNameFromDate(date = new Date()) {
  return DAYS[date.getDay() === 0 ? 6 : date.getDay() - 1];
}

function resolveDaySchedule(plan, dayName) {
  const schedule = plan?.activityPlan?.weeklySchedule || [];
  let dayPlan = schedule.find((d) => d.day === dayName);
  if (!dayPlan) return null;

  const plain = dayPlan.toObject?.() || dayPlan;
  if (!plain.locationOptions?.home?.exercises?.length && plain.exercises?.length) {
    const legacyExercises = plain.exercises.map(attachDefaultAlternatives);
    return {
      ...plain,
      locationOptions: {
        home: { focus: plain.focus, exercises: legacyExercises },
        gym: { focus: plain.focus, exercises: legacyExercises },
        ground: { focus: plain.focus, exercises: legacyExercises },
      },
    };
  }
  return plain;
}

export function getWorkoutForDay(plan, dayName, location = "home") {
  const dayPlan = resolveDaySchedule(plan, dayName);
  if (!dayPlan) return null;

  const loc = ["home", "gym", "ground"].includes(location) ? location : "home";
  const block = dayPlan.locationOptions?.[loc] || { focus: dayPlan.focus, exercises: [] };

  return {
    day: dayName,
    isRestDay: Boolean(dayPlan.isRestDay),
    location: loc,
    focus: dayPlan.isRestDay ? dayPlan.focus : block.focus || dayPlan.focus,
    notes: dayPlan.notes || "",
    exercises: dayPlan.isRestDay ? [] : (block.exercises || []).map(attachDefaultAlternatives),
  };
}

export function getDietForDay(plan, dayName, dietChoice = "veg") {
  const weekly = plan?.dietPlan?.weeklyMeals || [];
  const dayDiet = weekly.find((d) => d.day === dayName);
  const choice = dietChoice === "nonveg" ? "nonveg" : "veg";

  if (dayDiet) {
    const veg = dayDiet.veg?.length ? dayDiet.veg : dayDiet.meals || [];
    const nonveg = dayDiet.nonveg?.length ? dayDiet.nonveg : dayDiet.meals || [];
    const meals = choice === "nonveg" ? nonveg : veg;
    return {
      day: dayName,
      dailyCaloriesTarget: dayDiet.dailyCaloriesTarget || plan?.dietPlan?.dailyCaloriesTarget || 2000,
      notes: dayDiet.notes || "",
      dietChoice: choice,
      meals,
      veg,
      nonveg,
      hasVeg: veg.length > 0,
      hasNonveg: nonveg.length > 0,
    };
  }

  return {
    day: dayName,
    dailyCaloriesTarget: plan?.dietPlan?.dailyCaloriesTarget || 2000,
    notes: plan?.dietPlan?.notes || "",
    dietChoice: choice,
    meals: plan?.dietPlan?.meals || [],
    veg: plan?.dietPlan?.meals || [],
    nonveg: plan?.dietPlan?.meals || [],
    hasVeg: true,
    hasNonveg: true,
  };
}

export function getTodayBundle(plan, location, dietChoice) {
  const dayName = getDayNameFromDate();
  return {
    day: dayName,
    workout: plan ? getWorkoutForDay(plan, dayName, location) : null,
    diet: plan ? getDietForDay(plan, dayName, dietChoice) : null,
    planDurationWeeks: plan?.planDurationWeeks,
    planDurationNote: plan?.planDurationNote,
    summary: plan?.summary,
  };
}

export function getExercisesForDay(plan, dayName) {
  return getWorkoutForDay(plan, dayName, "home");
}

export function canGenerateProfileScore(plan) {
  if (!plan) return { allowed: false, reason: "No active plan found.", daysUntilNext: 0 };
  if (!plan.lastProfileScoreAt && !plan.lastProgressSyncAt) {
    return { allowed: true, daysUntilNext: 0 };
  }
  const last = new Date(plan.lastProfileScoreAt || plan.lastProgressSyncAt).getTime();
  const daysElapsed = Math.floor((Date.now() - last) / (1000 * 60 * 60 * 24));
  if (daysElapsed >= PROFILE_SCORE_INTERVAL_DAYS) {
    return { allowed: true, daysUntilNext: 0 };
  }
  return {
    allowed: false,
    daysUntilNext: PROFILE_SCORE_INTERVAL_DAYS - daysElapsed,
    reason: `Profile score available again in ${PROFILE_SCORE_INTERVAL_DAYS - daysElapsed} day(s).`,
  };
}

async function collectProgressStats(userId, periodDays = 15) {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - periodDays);

  const [workoutLogs, dietLogs, waterLogs, weightLogsRaw, profile] = await Promise.all([
    WorkoutLog.find({ user: userId, date: { $gte: start, $lte: end } }),
    DietLog.find({ user: userId, date: { $gte: start, $lte: end } }),
    WaterLog.find({ user: userId, date: { $gte: start, $lte: end } }),
    WeightLog.find({ user: userId, date: { $gte: start, $lte: end } }).sort({ date: 1, updatedAt: 1 }),
    HealthProfile.findOne({ user: userId }),
  ]);

  // One weight per day for AI / progress math (newest first for dedupe, then chronological)
  const weightLogs = dedupeWeightsByDay([...weightLogsRaw].reverse()).reverse();

  const startWeight = weightLogs[0]?.weightKg ?? profile?.weightKg;
  const endWeight = weightLogs[weightLogs.length - 1]?.weightKg ?? profile?.weightKg;

  return {
    periodDays,
    periodStart: start.toISOString().slice(0, 10),
    periodEnd: end.toISOString().slice(0, 10),
    totalWorkouts: workoutLogs.length,
    totalWorkoutMinutes: workoutLogs.reduce((s, l) => s + (l.durationMinutes || 0), 0),
    avgDailyCalories: Math.round(dietLogs.reduce((s, l) => s + (l.calories || 0), 0) / Math.max(1, periodDays)),
    avgDailyWaterMl: Math.round(waterLogs.reduce((s, l) => s + (l.amountMl || 0), 0) / Math.max(1, periodDays)),
    mealsLogged: dietLogs.length,
    weightEntries: weightLogs.length,
    startWeightKg: startWeight,
    endWeightKg: endWeight,
    weightChangeKg:
      startWeight != null && endWeight != null ? Number((endWeight - startWeight).toFixed(1)) : null,
    currentWeightKg: profile?.weightKg,
    heightCm: profile?.heightCm,
    age: profile?.age,
    gender: profile?.gender,
    activityLevel: profile?.activityLevel,
    dietPreference: profile?.dietPreference,
    dietAvoids: profile?.dietAvoids || [],
  };
}

export async function buildUserContextForAI(userId) {
  const [profile, goal, plan, recentWeightsRaw] = await Promise.all([
    HealthProfile.findOne({ user: userId }),
    Goal.findOne({ user: userId, status: "active" }).sort({ createdAt: -1 }),
    getActiveUserPlan(userId),
    WeightLog.find({ user: userId }).sort({ date: -1, updatedAt: -1 }).limit(30),
  ]);
  const stats = await collectProgressStats(userId, 15);
  const latestScore = plan?.profileScores?.length ? plan.profileScores[plan.profileScores.length - 1] : null;
  const recentWeights = dedupeWeightsByDay(recentWeightsRaw).slice(0, 8);

  return {
    profile: profile
      ? {
          heightCm: profile.heightCm,
          weightKg: profile.weightKg,
          age: profile.age,
          gender: profile.gender,
          activityLevel: profile.activityLevel,
          dietPreference: profile.dietPreference,
          dietAvoids: profile.dietAvoids,
        }
      : null,
    goal: goal ? { type: goal.type, targetWeightKg: goal.targetWeightKg } : null,
    planSummary: plan?.summary,
    planDurationWeeks: plan?.planDurationWeeks,
    recentWeights: recentWeights.map((w) => ({
      date: w.date,
      weightKg: w.weightKg,
      waistCm: w.waistCm,
    })),
    last15DayStats: stats,
    latestProfileScore: latestScore
      ? { score: latestScore.score, feedback: latestScore.feedback, scoredAt: latestScore.scoredAt }
      : null,
  };
}

const PROFILE_SCORE_SCHEMA = {
  score: "number 0-100 overall adherence and progress score",
  feedback: "string overall assessment with full profile context",
  strengths: ["string"],
  improvements: ["string"],
};

export async function generateProfileScore(userId) {
  const plan = await getActiveUserPlan(userId);
  if (!plan) return { success: false, message: "No active plan found." };

  const eligibility = canGenerateProfileScore(plan);
  if (!eligibility.allowed) {
    return { success: false, message: eligibility.reason, daysUntilNext: eligibility.daysUntilNext };
  }

  const [goal, context, stats] = await Promise.all([
    Goal.findOne({ user: userId, status: "active" }).sort({ createdAt: -1 }),
    buildUserContextForAI(userId),
    collectProgressStats(userId, 15),
  ]);

  let scorePayload = {
    score: Math.min(
      100,
      Math.round(
        (Math.min(stats.totalWorkouts, 12) / 12) * 40 +
          (Math.min(stats.mealsLogged, 30) / 30) * 30 +
          (Math.min(stats.weightEntries, 8) / 8) * 30
      )
    ),
    feedback:
      "Keep logging workouts, meals, water, and weight. Consistency over the next 15 days will unlock clearer coaching.",
    strengths: stats.totalWorkouts > 0 ? ["You stayed active this period."] : [],
    improvements: ["Log weight after workouts", "Stay consistent with meals and hydration"],
  };
  let provider = "static";

  const prompt =
    "You are FitAI reviewing a customer's full profile and last 15 days of progress.\n" +
    "Return ONLY valid JSON:\n" +
    JSON.stringify(PROFILE_SCORE_SCHEMA, null, 2) +
    "\n\nFull customer context:\n" +
    JSON.stringify(context, null, 2) +
    "\n\nGoal: " +
    (goal?.type || "maintenance") +
    "\nProvide an honest overall profile score and progress summary.";

  if (process.env.GEMINI_API_KEY) {
    const result = await aiService.chat(prompt);
    const parsed = result.success ? safeJsonExtract(result.answer) : null;

    await logAICall({
      userId,
      purpose: "progress_sync",
      prompt,
      response: result.answer || "",
      success: result.success && Boolean(parsed),
      parsedJson: parsed,
      errorMessage: result.success
        ? parsed
          ? undefined
          : "Failed to parse profile score JSON"
        : [result.errorCode, result.errorDetail].filter(Boolean).join(": ") || result.answer,
    });

    if (parsed) {
      scorePayload = {
        score: Math.max(0, Math.min(100, Number(parsed.score || scorePayload.score))),
        feedback: String(parsed.feedback || scorePayload.feedback),
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : scorePayload.strengths,
        improvements: Array.isArray(parsed.improvements)
          ? parsed.improvements.map(String)
          : scorePayload.improvements,
      };
      provider = "gemini";
    }
  }

  plan.profileScores.push({
    scoredAt: new Date(),
    periodDays: 15,
    score: scorePayload.score,
    feedback: scorePayload.feedback,
    strengths: scorePayload.strengths,
    improvements: scorePayload.improvements,
    stats,
  });
  plan.lastProfileScoreAt = new Date();
  await plan.save();

  return {
    success: true,
    provider,
    plan,
    profileScore: plan.profileScores[plan.profileScores.length - 1],
    stats,
  };
}

// Back-compat aliases used by older controllers
export const canSyncProgress = canGenerateProfileScore;
export const syncMonthlyProgress = generateProfileScore;
