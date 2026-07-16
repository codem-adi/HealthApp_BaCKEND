import { WaterLog } from "../../models/WaterLog.js";
import { DietLog } from "../../models/DietLog.js";
import { WorkoutLog } from "../../models/WorkoutLog.js";
import { Goal } from "../../models/Goal.js";
import { HealthProfile } from "../../models/HealthProfile.js";
import { todayRange } from "../../utils/date.js";
import {
  canGenerateProfileScore,
  getActiveUserPlan,
  getDayNameFromDate,
  getDietForDay,
  getWorkoutForDay,
} from "../plans/plan.service.js";

const DEFAULT_WATER_GOAL_ML = 2000;
const DEFAULT_CALORIE_TARGET = 2200;

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

function dateKey(date) {
  const d = startOfDay(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDateInput(value) {
  if (!value) return null;
  const match = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (Number.isNaN(d.getTime())) return null;
    return d;
  }
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function earliestAllowedDate(age) {
  // age 20 in 2026 → 2026 - 20 + 5 = 2011
  const earliestYear = new Date().getFullYear() - (Number(age) || 18) + 5;
  return startOfDay(new Date(earliestYear, 0, 1));
}

function daysBetween(a, b) {
  return Math.max(1, Math.round((startOfDay(b) - startOfDay(a)) / (1000 * 60 * 60 * 24)) + 1);
}

function scoreFromDay(day) {
  return Math.min(
    100,
    Math.round(
      (Math.min(100, (day.waterMl / DEFAULT_WATER_GOAL_ML) * 100) +
        Math.min(100, (day.calories / DEFAULT_CALORIE_TARGET) * 100) +
        (day.workouts > 0 ? 100 : 0)) /
        3
    )
  );
}

function buildDailyBuckets(rangeStart, rangeEnd) {
  const buckets = [];
  const cursor = startOfDay(rangeStart);
  const last = startOfDay(rangeEnd);
  while (cursor <= last) {
    buckets.push({
      key: dateKey(cursor),
      label: cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      waterMl: 0,
      calories: 0,
      workouts: 0,
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return buckets;
}

function buildMonthlyBuckets(rangeStart, rangeEnd) {
  const buckets = [];
  const cursor = new Date(rangeStart.getFullYear(), rangeStart.getMonth(), 1);
  const last = new Date(rangeEnd.getFullYear(), rangeEnd.getMonth(), 1);
  while (cursor <= last) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
    buckets.push({
      key,
      label: cursor.toLocaleDateString("en-US", { month: "short", year: "2-digit" }),
      waterMl: 0,
      calories: 0,
      workouts: 0,
    });
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return buckets;
}

function bucketKeyFor(date, mode) {
  if (mode === "month") {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }
  return dateKey(date);
}

async function buildConsistency({ userId, period, fromInput, toInput, age }) {
  const today = endOfDay(new Date());
  const minDate = earliestAllowedDate(age);
  let rangeEnd = today;
  let rangeStart;
  let resolvedPeriod = period || "week";

  if (resolvedPeriod === "custom") {
    const from = parseDateInput(fromInput);
    const to = parseDateInput(toInput);
    rangeStart = from ? startOfDay(from) : startOfDay(new Date(Date.now() - 6 * 86400000));
    rangeEnd = to ? endOfDay(to) : today;
  } else if (resolvedPeriod === "month") {
    rangeStart = startOfDay(new Date());
    rangeStart.setDate(rangeStart.getDate() - 29);
  } else if (resolvedPeriod === "year") {
    rangeStart = startOfDay(new Date());
    rangeStart.setFullYear(rangeStart.getFullYear() - 1);
    rangeStart.setDate(rangeStart.getDate() + 1);
  } else {
    resolvedPeriod = "week";
    rangeStart = startOfDay(new Date());
    rangeStart.setDate(rangeStart.getDate() - 6);
  }

  if (rangeStart < minDate) rangeStart = new Date(minDate);
  if (rangeEnd > today) rangeEnd = today;
  if (rangeStart > rangeEnd) rangeStart = startOfDay(rangeEnd);

  const spanDays = daysBetween(rangeStart, rangeEnd);
  let mode = "day";
  if (resolvedPeriod === "year" || spanDays > 180) mode = "month";
  else if (spanDays > 45) mode = "week";

  // For week mode aggregation of custom medium ranges, use weekly keys
  let buckets;
  if (mode === "month") {
    buckets = buildMonthlyBuckets(rangeStart, rangeEnd);
  } else if (mode === "week") {
    buckets = [];
    const cursor = startOfDay(rangeStart);
    while (cursor <= rangeEnd) {
      const weekEnd = new Date(cursor);
      weekEnd.setDate(weekEnd.getDate() + 6);
      if (weekEnd > rangeEnd) weekEnd.setTime(rangeEnd.getTime());
      buckets.push({
        key: dateKey(cursor),
        label: `${cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`,
        waterMl: 0,
        calories: 0,
        workouts: 0,
        _end: dateKey(weekEnd),
      });
      cursor.setDate(cursor.getDate() + 7);
    }
  } else {
    buckets = buildDailyBuckets(rangeStart, rangeEnd);
    // Shorter labels for week preset
    if (resolvedPeriod === "week") {
      buckets = buckets.map((b) => ({
        ...b,
        label: new Date(b.key + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" }),
      }));
    }
  }

  const map = new Map(buckets.map((b) => [b.key, b]));

  const [waterLogs, dietLogs, workoutLogs] = await Promise.all([
    WaterLog.find({ user: userId, date: { $gte: rangeStart, $lte: rangeEnd } }),
    DietLog.find({ user: userId, date: { $gte: rangeStart, $lte: rangeEnd } }),
    WorkoutLog.find({ user: userId, date: { $gte: rangeStart, $lte: rangeEnd } }),
  ]);

  function findBucketKey(date) {
    if (mode === "month") return bucketKeyFor(date, "month");
    if (mode === "week") {
      for (const b of buckets) {
        if (dateKey(date) >= b.key && dateKey(date) <= b._end) return b.key;
      }
      return buckets[buckets.length - 1]?.key;
    }
    return dateKey(date);
  }

  for (const log of waterLogs) {
    const key = findBucketKey(new Date(log.date));
    if (map.has(key)) map.get(key).waterMl += log.amountMl || 0;
  }
  for (const log of dietLogs) {
    const key = findBucketKey(new Date(log.date));
    if (map.has(key)) map.get(key).calories += log.calories || 0;
  }
  for (const log of workoutLogs) {
    const key = findBucketKey(new Date(log.date));
    if (map.has(key)) map.get(key).workouts += 1;
  }

  const progress = buckets.map(({ _end, ...day }) => ({
    ...day,
    score: scoreFromDay(day),
  }));

  return {
    period: resolvedPeriod,
    mode,
    from: dateKey(rangeStart),
    to: dateKey(rangeEnd),
    minDate: dateKey(minDate),
    maxDate: dateKey(today),
    buckets: progress,
  };
}

export async function summary(req, res) {
  const { start, end } = todayRange();
  const userId = req.user.id;
  const period = String(req.query.period || "week").toLowerCase();
  const from = req.query.from;
  const to = req.query.to;

  const [waterLogs, dietLogs, workoutLogs, activeGoal, profile] = await Promise.all([
    WaterLog.find({ user: userId, date: { $gte: start, $lte: end } }),
    DietLog.find({ user: userId, date: { $gte: start, $lte: end } }),
    WorkoutLog.find({ user: userId, date: { $gte: start, $lte: end } }),
    Goal.findOne({ user: userId, status: "active" }).sort({ createdAt: -1 }),
    HealthProfile.findOne({ user: userId }),
  ]);

  const waterMl = waterLogs.reduce((sum, l) => sum + l.amountMl, 0);
  const calories = dietLogs.reduce((sum, l) => sum + (l.calories || 0), 0);
  const workoutMinutes = workoutLogs.reduce((sum, l) => sum + (l.durationMinutes || 0), 0);

  const completion = {
    water: Math.min(100, Math.round((waterMl / DEFAULT_WATER_GOAL_ML) * 100)),
    diet: Math.min(100, Math.round((calories / DEFAULT_CALORIE_TARGET) * 100)),
    workout: workoutLogs.length > 0 ? 100 : 15,
  };
  const dailyScore = Math.round((completion.water + completion.diet + completion.workout) / 3);

  const consistency = await buildConsistency({
    userId,
    period,
    fromInput: from,
    toInput: to,
    age: profile?.age || 18,
  });

  const weekStart = startOfDay(new Date());
  weekStart.setDate(weekStart.getDate() - 6);
  const weeklyWorkoutLogs = await WorkoutLog.find({
    user: userId,
    date: { $gte: weekStart, $lte: end },
  }).sort({ date: -1 });

  const recentWorkouts = weeklyWorkoutLogs.slice(0, 4).map((log) => ({
    _id: log._id,
    exerciseName: log.exerciseName,
    sets: log.sets,
    reps: log.reps,
    durationMinutes: log.durationMinutes || 0,
    date: log.date,
  }));

  const insights = [
    waterMl >= DEFAULT_WATER_GOAL_ML
      ? "Hydration is on target today."
      : `Drink ${Math.max(DEFAULT_WATER_GOAL_ML - waterMl, 0)} ml more to hit today's hydration goal.`,
    workoutLogs.length > 0
      ? "Workout logged today. Great job keeping the streak alive."
      : "No workout logged yet today. Even a short mobility session counts.",
    calories > 0
      ? `${dietLogs.length} meals logged today. Keep nutrition tracking consistent.`
      : "Start logging meals to unlock better nutrition insights.",
  ];

  const activePlan = await getActiveUserPlan(userId);
  const todayName = getDayNameFromDate();
  const todayWorkout = activePlan ? getWorkoutForDay(activePlan, todayName, "home") : null;
  const todayDiet = activePlan ? getDietForDay(activePlan, todayName, "veg") : null;
  const scoreEligibility = canGenerateProfileScore(activePlan);
  const latestScore = activePlan?.profileScores?.length
    ? activePlan.profileScores[activePlan.profileScores.length - 1]
    : null;

  if (todayWorkout?.isRestDay) {
    insights.unshift("Today is a planned rest day. Light walking and stretching are enough.");
  } else if (todayWorkout?.exercises?.length) {
    insights.unshift("Open Workouts and pick Home, Gym, or Ground for today's session.");
  }

  if (latestScore?.feedback) {
    insights.push(`Latest profile score ${latestScore.score}/100: ${latestScore.feedback}`);
  }

  res.json({
    success: true,
    date: start.toISOString().slice(0, 10),
    score: dailyScore,
    water: {
      totalMl: waterMl,
      goalMl: DEFAULT_WATER_GOAL_ML,
      progressPercent: completion.water,
      extraMl: Math.max(0, waterMl - DEFAULT_WATER_GOAL_ML),
      isOverGoal: waterMl > DEFAULT_WATER_GOAL_ML,
    },
    diet: {
      totalCalories: calories,
      targetCalories: todayDiet?.dailyCaloriesTarget || DEFAULT_CALORIE_TARGET,
      mealsLogged: dietLogs.length,
      progressPercent: completion.diet,
    },
    workouts: {
      sessionsToday: workoutLogs.length,
      completedToday: workoutLogs.length > 0,
      durationMinutes: workoutMinutes,
      progressPercent: completion.workout,
    },
    weeklyProgress: consistency.buckets,
    consistency,
    profileAge: profile?.age || null,
    recentWorkouts,
    insights,
    goal: activeGoal,
    todayPlan: activePlan
      ? {
          day: todayName,
          summary: activePlan.summary,
          isRestDay: Boolean(todayWorkout?.isRestDay),
          dietTarget: todayDiet?.dailyCaloriesTarget,
        }
      : null,
    profileScore: {
      canGenerate: scoreEligibility.allowed,
      daysUntilNext: scoreEligibility.daysUntilNext || 0,
      message: scoreEligibility.reason,
      lastScoreAt: activePlan?.lastProfileScoreAt,
      intervalDays: 15,
      latest: latestScore,
    },
  });
}
