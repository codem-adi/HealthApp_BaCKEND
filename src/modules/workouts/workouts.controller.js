import { WorkoutLog } from "../../models/WorkoutLog.js";
import { HealthProfile } from "../../models/HealthProfile.js";
import { Goal } from "../../models/Goal.js";
import {
  buildStaticFullPlan,
  generateUserPlan,
  getActiveUserPlan,
  getDayNameFromDate,
  getWorkoutForDay,
} from "../plans/plan.service.js";
import {
  getOrCreateTodaySession,
  switchTodayLocation,
  markExerciseCompleted,
  addManualExerciseToToday,
  serializeSession,
} from "./workoutSession.service.js";

const EXERCISE_LIBRARY = [
  { name: "Push-Ups", category: "Bodyweight", muscleGroup: "Chest" },
  { name: "Incline Push-Ups", category: "Bodyweight", muscleGroup: "Chest" },
  { name: "Bench Press", category: "Strength", muscleGroup: "Chest" },
  { name: "Dumbbell Chest Press", category: "Strength", muscleGroup: "Chest" },
  { name: "Chest Fly", category: "Strength", muscleGroup: "Chest" },
  { name: "Pull-Ups", category: "Bodyweight", muscleGroup: "Back" },
  { name: "Lat Pulldown", category: "Strength", muscleGroup: "Back" },
  { name: "Bent-Over Row", category: "Strength", muscleGroup: "Back" },
  { name: "Seated Cable Row", category: "Strength", muscleGroup: "Back" },
  { name: "Deadlift", category: "Strength", muscleGroup: "Posterior Chain" },
  { name: "Romanian Deadlift", category: "Strength", muscleGroup: "Hamstrings" },
  { name: "Squat", category: "Strength", muscleGroup: "Legs" },
  { name: "Goblet Squat", category: "Strength", muscleGroup: "Legs" },
  { name: "Leg Press", category: "Strength", muscleGroup: "Legs" },
  { name: "Lunges", category: "Bodyweight", muscleGroup: "Legs" },
  { name: "Walking Lunges", category: "Bodyweight", muscleGroup: "Legs" },
  { name: "Leg Extension", category: "Strength", muscleGroup: "Quads" },
  { name: "Hamstring Curl", category: "Strength", muscleGroup: "Hamstrings" },
  { name: "Calf Raises", category: "Bodyweight", muscleGroup: "Calves" },
  { name: "Overhead Press", category: "Strength", muscleGroup: "Shoulders" },
  { name: "Lateral Raises", category: "Strength", muscleGroup: "Shoulders" },
  { name: "Front Raises", category: "Strength", muscleGroup: "Shoulders" },
  { name: "Arnold Press", category: "Strength", muscleGroup: "Shoulders" },
  { name: "Bicep Curls", category: "Strength", muscleGroup: "Arms" },
  { name: "Hammer Curls", category: "Strength", muscleGroup: "Arms" },
  { name: "Tricep Pushdown", category: "Strength", muscleGroup: "Arms" },
  { name: "Overhead Tricep Extension", category: "Strength", muscleGroup: "Arms" },
  { name: "Dips", category: "Bodyweight", muscleGroup: "Arms" },
  { name: "Plank", category: "Core", muscleGroup: "Core" },
  { name: "Mountain Climbers", category: "Core", muscleGroup: "Core" },
  { name: "Russian Twists", category: "Core", muscleGroup: "Core" },
  { name: "Bicycle Crunches", category: "Core", muscleGroup: "Core" },
  { name: "Burpees", category: "HIIT", muscleGroup: "Full Body" },
  { name: "Jumping Jacks", category: "HIIT", muscleGroup: "Full Body" },
  { name: "High Knees", category: "HIIT", muscleGroup: "Cardio" },
  { name: "Treadmill Run", category: "Cardio", muscleGroup: "Cardio" },
  { name: "Cycling", category: "Cardio", muscleGroup: "Cardio" },
  { name: "Rowing", category: "Cardio", muscleGroup: "Full Body" },
  { name: "Elliptical", category: "Cardio", muscleGroup: "Cardio" },
  { name: "Jump Rope", category: "Cardio", muscleGroup: "Cardio" },
];

export async function createLog(req, res) {
  const { exerciseName, sets, reps, durationMinutes, caloriesBurned, notes, date } = req.body || {};
  if (!exerciseName) {
    return res.status(400).json({ success: false, message: "exerciseName is required." });
  }

  const log = await WorkoutLog.create({
    user: req.user.id,
    exerciseName,
    sets,
    reps,
    durationMinutes,
    caloriesBurned,
    notes,
    date: date ? new Date(date) : undefined,
  });

  res.status(201).json({ success: true, log });
}

export async function listLogs(req, res) {
  const limit = Math.min(Number(req.query.limit) || 50, 200);
  const logs = await WorkoutLog.find({ user: req.user.id }).sort({ date: -1 }).limit(limit);
  res.json({ success: true, logs });
}

export async function searchExercises(req, res) {
  const query = String(req.query.query || "")
    .trim()
    .toLowerCase();

  if (query.length < 3) {
    return res.json({ success: true, exercises: [] });
  }

  const startsWithMatches = EXERCISE_LIBRARY.filter((exercise) =>
    exercise.name.toLowerCase().startsWith(query)
  );

  const containsMatches = EXERCISE_LIBRARY.filter(
    (exercise) =>
      !exercise.name.toLowerCase().startsWith(query) && exercise.name.toLowerCase().includes(query)
  );

  const exercises = [...startsWithMatches, ...containsMatches].slice(0, 8);

  res.json({ success: true, exercises });
}

export async function suggestedExercises(req, res) {
  const recent = await WorkoutLog.find({ user: req.user.id }).sort({ date: -1 }).limit(12);
  const recentNames = new Set(recent.map((log) => log.exerciseName.toLowerCase()));

  const preferred = EXERCISE_LIBRARY.filter((exercise) => recentNames.has(exercise.name.toLowerCase()));
  const fallback = EXERCISE_LIBRARY.filter((exercise) => !recentNames.has(exercise.name.toLowerCase()));

  res.json({
    success: true,
    exercises: [...preferred, ...fallback].slice(0, 8),
  });
}

export async function weeklySchedule(req, res) {
  const plan = await getActiveUserPlan(req.user.id);
  if (!plan) {
    return res.json({
      success: true,
      schedule: [],
      message: "No saved plan yet. Complete onboarding or regenerate your plan from Profile.",
    });
  }

  res.json({
    success: true,
    schedule: plan.activityPlan?.weeklySchedule || [],
    planDurationWeeks: plan.planDurationWeeks,
    planDurationNote: plan.planDurationNote,
  });
}

export async function dailyWorkoutPlan(req, res) {
  const dayName = getDayNameFromDate();
  const location = String(req.query.location || "").toLowerCase();

  let savedPlan = await getActiveUserPlan(req.user.id);

  if (!savedPlan) {
    const [profile, goal] = await Promise.all([
      HealthProfile.findOne({ user: req.user.id }),
      Goal.findOne({ user: req.user.id, status: "active" }).sort({ createdAt: -1 }),
    ]);

    if (profile && goal) {
      const generated = await generateUserPlan(req.user.id);
      savedPlan = generated.plan || null;
    }
  }

  if (savedPlan) {
    const preferredLocation =
      location && ["home", "gym", "ground"].includes(location)
        ? location
        : savedPlan.activityPlan?.weeklySchedule?.find((d) => d.day === dayName)?.primaryLocation || "home";

    const workout = getWorkoutForDay(savedPlan, dayName, preferredLocation);
    if (workout) {
      return res.json({
        success: true,
        provider: savedPlan.provider,
        day: dayName,
        location: workout.location,
        primaryLocation: workout.primaryLocation,
        isRestDay: workout.isRestDay,
        focus: workout.focus,
        notes: workout.notes,
        plan: { exercises: workout.exercises },
        planDurationWeeks: savedPlan.planDurationWeeks,
        planDurationNote: savedPlan.planDurationNote,
        servedFrom: "saved_plan",
      });
    }
  }

  const profile = await HealthProfile.findOne({ user: req.user.id });
  const goal = await Goal.findOne({ user: req.user.id, status: "active" }).sort({ createdAt: -1 });

  if (!profile || !goal) {
    return res.json({
      success: true,
      provider: "static",
      day: dayName,
      plan: { exercises: [] },
      message: "Complete onboarding to get your 7-day workout plan.",
    });
  }

  const staticPlan = buildStaticFullPlan(profile, goal);
  const loc = ["home", "gym", "ground"].includes(location) ? location : "home";
  const workout = getWorkoutForDay({ ...staticPlan, activityPlan: staticPlan.activityPlan }, dayName, loc);

  return res.json({
    success: true,
    provider: "static",
    day: dayName,
    location: workout?.location || loc,
    isRestDay: workout?.isRestDay || false,
    focus: workout?.focus || "",
    notes: workout?.notes || "",
    plan: { exercises: workout?.exercises || [] },
    servedFrom: "static_fallback",
  });
}

export async function getTodaySession(req, res) {
  const preferred = String(req.query.location || "gym").toLowerCase();
  const session = await getOrCreateTodaySession(req.user.id, preferred);
  res.json({ success: true, session: serializeSession(session) });
}

export async function changeTodayLocation(req, res) {
  const location = String(req.body?.location || "").toLowerCase();
  const result = await switchTodayLocation(req.user.id, location);
  if (!result.success) {
    return res.status(result.status || 400).json(result);
  }
  res.json({ success: true, session: serializeSession(result.session) });
}

export async function completeTodayExercise(req, res) {
  const result = await markExerciseCompleted(
    req.user.id,
    req.body?.exerciseName,
    req.body?.completed !== false,
    {
      performedName: req.body?.performedName,
      caloriesBurned: req.body?.caloriesBurned,
      timeTakenSeconds: req.body?.timeTakenSeconds,
      sets: req.body?.sets,
      reps: req.body?.reps,
      durationMinutes: req.body?.durationMinutes,
    }
  );
  if (!result.success) {
    return res.status(result.status || 400).json(result);
  }
  res.json({ success: true, session: serializeSession(result.session) });
}

export async function addTodayExercise(req, res) {
  const result = await addManualExerciseToToday(req.user.id, req.body || {});
  if (!result.success) {
    return res.status(result.status || 400).json(result);
  }
  res.status(201).json({ success: true, session: serializeSession(result.session) });
}
