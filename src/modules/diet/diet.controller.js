import { DietLog } from "../../models/DietLog.js";
import { HealthProfile } from "../../models/HealthProfile.js";
import { Goal } from "../../models/Goal.js";
import { todayRange, startOfDay, endOfDay } from "../../utils/date.js";
import { AIService } from "../../ai/index.js";
import { logAICall } from "../../services/aiLogger.js";
import { getActiveUserPlan, getDayNameFromDate, getDietForDay } from "../plans/plan.service.js";
import { FOOD_LIBRARY, searchFoodLibrary, getFoodById, calcFoodCalories } from "../../data/foodLibrary.js";

const aiService = new AIService();

const VALID_MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack"];

function normalizeMealType(raw) {
  const t = String(raw || "").toLowerCase().trim();
  if (VALID_MEAL_TYPES.includes(t)) return t;
  if (t.includes("breakfast")) return "breakfast";
  if (t.includes("lunch")) return "lunch";
  if (t.includes("dinner")) return "dinner";
  if (t.includes("snack")) return "snack";
  return "snack";
}

function normalizeAvoidList(list) {
  if (!Array.isArray(list)) return [];
  return list.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
}

function containsAvoid(mealText, avoidList) {
  const txt = String(mealText || "").toLowerCase();
  return avoidList.some((avoid) => txt.includes(avoid));
}

function safeJsonExtract(text) {
  // Extract the first JSON object/array found in the string.
  if (typeof text !== "string") return null;
  const firstBrace = text.indexOf("{");
  const firstBracket = text.indexOf("[");
  let start = -1;
  if (firstBrace !== -1 && firstBracket !== -1) start = Math.min(firstBrace, firstBracket);
  else start = firstBrace !== -1 ? firstBrace : firstBracket;
  if (start < 0) return null;

  // Try progressively increasing end positions is complex; instead, take a best-effort slice.
  const slice = text.slice(start);
  try {
    return JSON.parse(slice);
  } catch {
    // Fallback: try trimming at last } or ].
    const lastBrace = slice.lastIndexOf("}");
    const lastBracket = slice.lastIndexOf("]");
    const end = Math.max(lastBrace, lastBracket);
    if (end <= 0) return null;
    const trimmed = slice.slice(0, end + 1);
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
}

export async function createLog(req, res) {
  const {
    mealType,
    foodName,
    quantity,
    calories,
    proteinG,
    carbsG,
    fatG,
    date,
    foodId,
    oncePerMealType,
    dietChoice,
  } = req.body || {};
  if (!foodName && !foodId) {
    return res.status(400).json({ success: false, message: "foodName is required." });
  }

  let resolvedName = foodName;
  let resolvedCalories = calories;
  let resolvedQty = quantity;
  const resolvedMealType = normalizeMealType(mealType);
  const resolvedDietChoice = ["veg", "nonveg"].includes(String(dietChoice || "").toLowerCase())
    ? String(dietChoice).toLowerCase()
    : "";

  if (foodId) {
    const food = getFoodById(foodId);
    if (food) {
      resolvedName = food.name;
      const qty = Number(quantity) || food.defaultQty || 1;
      resolvedQty = `${qty} ${food.unit}`;
      if (resolvedCalories == null || resolvedCalories === "") {
        resolvedCalories = calcFoodCalories(food, qty);
      }
    }
  }

  // Plan meals (breakfast/lunch/etc.): only one log per meal type per day.
  if (oncePerMealType) {
    const { start, end } = todayRange();
    const existing = await DietLog.findOne({
      user: req.user.id,
      mealType: resolvedMealType,
      date: { $gte: start, $lte: end },
    }).sort({ createdAt: -1 });

    if (existing) {
      return res.json({
        success: true,
        alreadyLogged: true,
        log: existing,
        message: `${resolvedMealType} is already logged today.`,
      });
    }
  }

  const log = await DietLog.create({
    user: req.user.id,
    mealType: resolvedMealType,
    foodName: resolvedName,
    quantity: resolvedQty,
    calories: Number(resolvedCalories) || 0,
    proteinG,
    carbsG,
    fatG,
    dietChoice: resolvedDietChoice,
    date: date ? new Date(date) : undefined,
  });

  res.status(201).json({ success: true, alreadyLogged: false, log });
}

export async function updateLog(req, res) {
  const id = String(req.params.id || "").trim();
  if (!id) {
    return res.status(400).json({ success: false, message: "Log id is required." });
  }

  const log = await DietLog.findOne({ _id: id, user: req.user.id });
  if (!log) {
    return res.status(404).json({ success: false, message: "Meal log not found." });
  }

  const { mealType, foodName, quantity, calories, proteinG, carbsG, fatG } = req.body || {};
  if (mealType != null) log.mealType = normalizeMealType(mealType);
  if (foodName != null && String(foodName).trim()) log.foodName = String(foodName).trim();
  if (quantity != null) log.quantity = quantity;
  if (calories != null && calories !== "") log.calories = Number(calories) || 0;
  if (proteinG != null) log.proteinG = Number(proteinG) || 0;
  if (carbsG != null) log.carbsG = Number(carbsG) || 0;
  if (fatG != null) log.fatG = Number(fatG) || 0;

  await log.save();
  res.json({ success: true, log });
}

export async function deleteLog(req, res) {
  const id = String(req.params.id || "").trim();
  if (!id) {
    return res.status(400).json({ success: false, message: "Log id is required." });
  }

  const deleted = await DietLog.findOneAndDelete({ _id: id, user: req.user.id });
  if (!deleted) {
    return res.status(404).json({ success: false, message: "Meal log not found." });
  }

  res.json({ success: true, deleted: true, id });
}

export async function searchFoods(req, res) {
  const query = String(req.query.query || "");
  const category = String(req.query.category || "");
  const diet = String(req.query.diet || "");
  const limit = Math.min(300, Math.max(10, Number(req.query.limit) || 80));
  const foods = searchFoodLibrary(query, category, diet).slice(0, limit);
  res.json({
    success: true,
    count: FOOD_LIBRARY.length,
    matched: foods.length,
    foods: foods.map((f) => ({
      ...f,
      sampleCalories: calcFoodCalories(f, f.defaultQty || 1),
    })),
  });
}

export async function dailyLogs(req, res) {
  const { start, end } = todayRange();
  const logs = await DietLog.find({ user: req.user.id, date: { $gte: start, $lte: end } }).sort({ date: 1 });

  const totals = logs.reduce(
    (acc, log) => {
      acc.calories += log.calories || 0;
      acc.proteinG += log.proteinG || 0;
      acc.carbsG += log.carbsG || 0;
      acc.fatG += log.fatG || 0;
      return acc;
    },
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
  );

  res.json({ success: true, logs, totals });
}

/** Daily calorie totals for charts (default last 30 days). */
export async function calorieHistory(req, res) {
  const days = Math.min(120, Math.max(7, Number(req.query.days) || 30));
  const end = endOfDay(new Date());
  const start = startOfDay(new Date());
  start.setDate(start.getDate() - (days - 1));

  const logs = await DietLog.find({
    user: req.user.id,
    date: { $gte: start, $lte: end },
  }).sort({ date: 1 });

  const byDay = {};
  for (let i = 0; i < days; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    byDay[key] = { date: key, calories: 0, label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) };
  }

  logs.forEach((log) => {
    const key = new Date(log.date).toISOString().slice(0, 10);
    if (!byDay[key]) {
      const d = new Date(log.date);
      byDay[key] = {
        date: key,
        calories: 0,
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      };
    }
    byDay[key].calories += Number(log.calories) || 0;
  });

  const points = Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));
  res.json({ success: true, days, points });
}

export async function mealSuggestions(req, res) {
  const profile = await HealthProfile.findOne({ user: req.user.id });
  const goal = await Goal.findOne({ user: req.user.id, status: "active" }).sort({ createdAt: -1 });

  if (!profile || !goal) {
    return res.json({
      success: true,
      source: "static",
      meals: [],
      message: "Complete onboarding first so FitAI can suggest meals for your goal.",
    });
  }

  const avoidList = normalizeAvoidList(profile.dietAvoids);
  const savedPlan = await getActiveUserPlan(req.user.id);
  const pref = String(profile.dietPreference || "both").toLowerCase();
  let requested = String(req.query.diet || "").toLowerCase();
  if (pref === "veg") requested = "veg";
  else if (pref === "nonveg") requested = "nonveg";
  else if (!requested || requested === "both") requested = "veg";

  const chosen = requested === "nonveg" ? "nonveg" : "veg";

  if (savedPlan) {
    const todayDiet = getDietForDay(savedPlan, getDayNameFromDate(), chosen);
    if (todayDiet?.meals?.length || todayDiet?.veg?.length || todayDiet?.nonveg?.length) {
      return res.json({
        success: true,
        source: "saved_plan",
        avoidFoods: avoidList,
        dietPreference: pref,
        dietChoice: todayDiet.dietChoice,
        dailyCaloriesTarget: todayDiet.dailyCaloriesTarget,
        notes: todayDiet.notes,
        day: todayDiet.day,
        hasVeg: pref !== "nonveg",
        hasNonveg: pref !== "veg",
        meals: (todayDiet.meals || []).map((meal) => {
          const mealType = normalizeMealType(meal.mealType || meal.name);
          return {
            mealType,
            name: meal.name || mealType,
            items: meal.items,
            calories: meal.caloriesApprox ?? meal.calories,
            notes: "",
          };
        }),
      });
    }
  }

  // If AI isn't configured, return a small static plan that respects avoid foods.
  if (!process.env.GEMINI_API_KEY) {
    const staticMeals = buildStaticMeals(goal.type, avoidList);
    return res.json({ success: true, source: "static", avoidFoods: avoidList, dietPreference: pref, meals: staticMeals });
  }

  const prompt =
    "Return ONLY valid JSON with this exact shape:\n" +
    "{ \"meals\": [ { \"mealType\": \"breakfast|lunch|dinner|snack\", \"name\": string, \"items\": string[], \"calories\": number, \"notes\": string } ] }\n\n" +
    "FitAI nutritional coach. User goal: " +
    goal.type +
    ". User profile: heightCm=" +
    profile.heightCm +
    ", weightKg=" +
    profile.weightKg +
    ", age=" +
    profile.age +
    ", activityLevel=" +
    profile.activityLevel +
    ", dietPreference=" +
    pref +
    ".\n" +
    "Foods to avoid (must not appear in meal items or name): " +
    (avoidList.length ? avoidList.join(", ") : "none") +
    ".\n\n" +
    (pref === "veg"
      ? "IMPORTANT: User is vegetarian — do not include meat, fish, or egg dishes.\n"
      : pref === "nonveg"
        ? "User prefers non-veg meals.\n"
        : "") +
    "Create a 1-day meal plan for an Indian audience. Keep meals practical and available foods. " +
    "Aim calories roughly around 2200 unless goal is weight_loss (lower) or muscle_gain (higher). " +
    "If avoid list includes curd/yogurt/dairy, do not suggest them.\n" +
    "Use concise item names (strings).";

  const result = await aiService.chat(prompt);
  const parsed = result.success ? safeJsonExtract(result.answer) : null;

  await logAICall({
    userId: req.user.id,
    purpose: "diet_suggestions",
    prompt,
    response: result.answer || "",
    success: result.success && Boolean(parsed?.meals),
    parsedJson: parsed,
    errorMessage: result.success ? (parsed ? undefined : "Unexpected AI response format") : result.answer,
  });

  if (!result.success) {
    const staticMeals = buildStaticMeals(goal.type, avoidList);
    return res.json({
      success: true,
      source: "static_fallback",
      avoidFoods: avoidList,
      dietPreference: pref,
      meals: staticMeals,
      message: result.answer,
    });
  }

  if (!parsed || !Array.isArray(parsed.meals)) {
    const staticMeals = buildStaticMeals(goal.type, avoidList);
    return res.json({
      success: true,
      source: "static_fallback",
      avoidFoods: avoidList,
      dietPreference: pref,
      meals: staticMeals,
      message: "AI returned an unexpected response format. Showing safe fallback meal suggestions.",
    });
  }

  // Avoid filtering based on the meal name; some safe names like "curd-free"
  // would be false positives. Only check the actual meal items.
  const meals = parsed.meals
    .slice(0, 6)
    .filter((m) => m && m.name && !containsAvoid(`${(m.items || []).join(" ")}`, avoidList));
  return res.json({ success: true, source: "gemini", avoidFoods: avoidList, dietPreference: pref, meals });
}

function buildStaticMeals(goalType, avoidList) {
  const safeNot = (text) => !containsAvoid(text, avoidList);

  const base = {
    weight_loss: [
      {
        mealType: "breakfast",
        name: "Oats + fruit",
        items: ["Oats", "banana", "nuts (small)"],
        calories: 400,
        notes: "Light, filling breakfast. Avoids dairy/curd.",
      },
      {
        mealType: "lunch",
        name: "Roti + dal + salad",
        items: ["2 rotis", "dal", "seasonal salad", "lemon dressing"],
        calories: 650,
        notes: "High fiber. No curd/yogurt.",
      },
      {
        mealType: "snack",
        name: "Roasted chana",
        items: ["roasted chana", "tea/coffee (no sugar if possible)"],
        calories: 250,
        notes: "Protein snack.",
      },
      {
        mealType: "dinner",
        name: "Veg khichdi (no yogurt)",
        items: ["moong dal khichdi", "vegetable side"],
        calories: 600,
        notes: "Comfort dinner without dairy.",
      },
    ],
    muscle_gain: [
      {
        mealType: "breakfast",
        name: "Poha + sprouts",
        items: ["poha", "sprouts", "peanuts (small)"],
        calories: 480,
        notes: "Energy + protein. Avoid dairy if needed.",
      },
      {
        mealType: "lunch",
        name: "Rice + rajma + salad",
        items: ["basmati rice", "rajma", "salad", "papad (optional)"],
        calories: 750,
        notes: "Protein-rich lunch. No curd/yogurt.",
      },
      {
        mealType: "snack",
        name: "Egg-free protein option",
        items: ["paneer (only if allowed)", "or soy chunks", "fruit"],
        calories: 350,
        notes: "If you avoid dairy, use soy chunks instead of paneer.",
      },
      {
        mealType: "dinner",
        name: "Chicken/veg (choose one) + roti",
        items: ["lean protein (as preferred)", "2 rotis", "vegetables"],
        calories: 700,
        notes: "Keep it balanced and avoid curd/yogurt.",
      },
    ],
    maintenance: [
      {
        mealType: "breakfast",
        name: "Idli + sambar",
        items: ["idli", "sambar", "coconut chutney"],
        calories: 420,
        notes: "Classic South Indian breakfast.",
      },
      {
        mealType: "lunch",
        name: "Curd-free meal: roti + bhaji + dal",
        items: ["roti", "mixed veg bhaji", "dal", "salad"],
        calories: 650,
        notes: "No curd by default.",
      },
      {
        mealType: "snack",
        name: "Sattu drink (or fruit + nuts)",
        items: ["sattu", "water", "lemon", "or fruit + nuts"],
        calories: 280,
        notes: "Choose what fits your avoid list.",
      },
      {
        mealType: "dinner",
        name: "Vegetable pulao + protein",
        items: ["pulao", "protein (dal/beans)", "veg side"],
        calories: 600,
        notes: "Balanced dinner, curd optional but avoided if selected.",
      },
    ],
    endurance: [
      {
        mealType: "breakfast",
        name: "Fruit + oats (pre-workout)",
        items: ["oats", "berries/banana", "honey optional (small)"],
        calories: 450,
        notes: "Energy without dairy.",
      },
      {
        mealType: "lunch",
        name: "Rice + chole + salad",
        items: ["rice", "chole", "salad"],
        calories: 700,
        notes: "Durable carbs + fiber.",
      },
      {
        mealType: "snack",
        name: "Milk-free protein snack",
        items: ["roasted makhana", "or nuts", "fruit"],
        calories: 260,
        notes: "Adjust based on avoid list.",
      },
      {
        mealType: "dinner",
        name: "Moong dal + roti + veg",
        items: ["moong dal", "roti", "vegetables"],
        calories: 610,
        notes: "Easy digestion after training.",
      },
    ],
  };

  const meals = base[goalType] || base.maintenance;
  // Remove anything that mentions an avoid item in actual meal items.
  // Note: some meal names might include "curd-free" which would be a false
  // positive if we searched in the name.
  return meals
    .filter((m) => safeNot(`${(m.items || []).join(" ")}`))
    .slice(0, 5);
}
