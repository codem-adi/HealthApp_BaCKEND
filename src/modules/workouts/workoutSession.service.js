import { DailyWorkoutSession } from "../../models/DailyWorkoutSession.js";
import { WorkoutLog } from "../../models/WorkoutLog.js";
import { HealthProfile } from "../../models/HealthProfile.js";
import { Goal } from "../../models/Goal.js";
import { startOfDay } from "../../utils/date.js";
import {
  getActiveUserPlan,
  getDayNameFromDate,
  getWorkoutForDay,
  generateUserPlan,
  buildStaticFullPlan,
} from "../plans/plan.service.js";

const VALID_LOCATIONS = ["home", "gym", "ground"];

function localDateKey(date = new Date()) {
  const d = startOfDay(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function mapPlanExercises(exercises = [], source = "plan") {
  return (exercises || []).map((ex) => ({
    name: ex.name,
    sets: Number(ex.sets) || 0,
    reps: Number(ex.reps) || 0,
    durationMinutes: Number(ex.durationMinutes) || 0,
    restSeconds: Number(ex.restSeconds) || 60,
    alternatives: ex.alternatives || [],
    completed: false,
    source,
  }));
}

function recomputeCompletion(session) {
  const list = session.exercises || [];
  if (!list.length) {
    session.isFullyCompleted = false;
    session.completedAt = undefined;
    return session;
  }
  const allDone = list.every((ex) => ex.completed);
  session.isFullyCompleted = allDone;
  if (allDone && !session.completedAt) {
    session.completedAt = new Date();
  }
  if (!allDone) {
    session.completedAt = undefined;
  }
  return session;
}

async function resolvePlanWorkout(userId, location) {
  const dayName = getDayNameFromDate();
  let savedPlan = await getActiveUserPlan(userId);

  if (!savedPlan) {
    const [profile, goal] = await Promise.all([
      HealthProfile.findOne({ user: userId }),
      Goal.findOne({ user: userId, status: "active" }).sort({ createdAt: -1 }),
    ]);
    if (profile && goal) {
      const generated = await generateUserPlan(userId);
      savedPlan = generated.plan || null;
    }
  }

  if (savedPlan) {
    const workout = getWorkoutForDay(savedPlan, dayName, location);
    return {
      dayName,
      location: workout?.location || location,
      isRestDay: Boolean(workout?.isRestDay),
      focus: workout?.focus || "",
      notes: workout?.notes || "",
      exercises: mapPlanExercises(workout?.exercises || []),
      provider: savedPlan.provider,
    };
  }

  const profile = await HealthProfile.findOne({ user: userId });
  const goal = await Goal.findOne({ user: userId, status: "active" }).sort({ createdAt: -1 });
  if (!profile || !goal) {
    return {
      dayName,
      location,
      isRestDay: false,
      focus: "",
      notes: "",
      exercises: [],
      provider: "none",
    };
  }

  const staticPlan = buildStaticFullPlan(profile, goal);
  const workout = getWorkoutForDay(
    { ...staticPlan, activityPlan: staticPlan.activityPlan },
    dayName,
    location
  );
  return {
    dayName,
    location: workout?.location || location,
    isRestDay: Boolean(workout?.isRestDay),
    focus: workout?.focus || "",
    notes: workout?.notes || "",
    exercises: mapPlanExercises(workout?.exercises || []),
    provider: "static",
  };
}

export async function getOrCreateTodaySession(userId, preferredLocation = "gym") {
  const dateKey = localDateKey();
  let session = await DailyWorkoutSession.findOne({ user: userId, dateKey });

  if (session) {
    return session;
  }

  const location = VALID_LOCATIONS.includes(preferredLocation) ? preferredLocation : "gym";
  const planWorkout = await resolvePlanWorkout(userId, location);

  session = await DailyWorkoutSession.create({
    user: userId,
    dateKey,
    date: startOfDay(new Date()),
    dayName: planWorkout.dayName,
    location: planWorkout.location,
    isRestDay: planWorkout.isRestDay,
    focus: planWorkout.focus,
    notes: planWorkout.notes,
    exercises: planWorkout.exercises,
    isFullyCompleted: false,
  });

  return session;
}

export async function switchTodayLocation(userId, nextLocation) {
  if (!VALID_LOCATIONS.includes(nextLocation)) {
    return { success: false, status: 400, message: "Location must be home, gym, or ground." };
  }

  const session = await getOrCreateTodaySession(userId);
  if (session.isFullyCompleted) {
    return {
      success: false,
      status: 400,
      message: "Today's workout is already completed. Location can't be changed.",
    };
  }

  if (session.location === nextLocation) {
    return { success: true, session };
  }

  const planWorkout = await resolvePlanWorkout(userId, nextLocation);
  const manualExercises = (session.exercises || []).filter((ex) => ex.source === "manual");

  session.location = nextLocation;
  session.isRestDay = planWorkout.isRestDay;
  session.focus = planWorkout.focus;
  session.notes = planWorkout.notes;
  session.dayName = planWorkout.dayName;
  session.exercises = [...planWorkout.exercises, ...manualExercises.map((ex) => ex.toObject?.() || ex)];
  recomputeCompletion(session);
  await session.save();

  return { success: true, session };
}

export async function markExerciseCompleted(userId, exerciseName, completed = true, extras = {}) {
  const session = await getOrCreateTodaySession(userId);
  const name = String(exerciseName || "").trim();
  if (!name) {
    return { success: false, status: 400, message: "exerciseName is required." };
  }

  const exercise = session.exercises.find((ex) => ex.name.toLowerCase() === name.toLowerCase());
  if (!exercise) {
    return { success: false, status: 404, message: "Exercise not found in today's workout." };
  }

  if (exercise.completed && completed) {
    return { success: true, session };
  }

  const performedName = String(extras.performedName || exercise.name).trim() || exercise.name;
  const usedAlternative = performedName.toLowerCase() !== String(exercise.name).toLowerCase();
  const caloriesBurned = Math.max(0, Number(extras.caloriesBurned) || 0);
  const timeTakenSeconds = Math.max(0, Number(extras.timeTakenSeconds) || 0);
  const durationMinutes =
    Number(extras.durationMinutes) > 0
      ? Number(extras.durationMinutes)
      : timeTakenSeconds > 0
        ? Math.max(1, Math.round(timeTakenSeconds / 60))
        : exercise.durationMinutes || 0;

  // If they picked an alternative, prefer that alternative's sets/reps when provided.
  const altMatch = (exercise.alternatives || []).find(
    (a) => String(a.name || "").toLowerCase() === performedName.toLowerCase()
  );
  const sets = Number(extras.sets) >= 0 && extras.sets !== undefined && extras.sets !== ""
    ? Number(extras.sets)
    : usedAlternative && altMatch?.sets != null
      ? Number(altMatch.sets) || exercise.sets
      : exercise.sets;
  const reps = Number(extras.reps) >= 0 && extras.reps !== undefined && extras.reps !== ""
    ? Number(extras.reps)
    : usedAlternative && altMatch?.reps != null
      ? Number(altMatch.reps) || exercise.reps
      : exercise.reps;

  exercise.completed = Boolean(completed);
  exercise.completedAt = completed ? new Date() : undefined;
  if (completed) {
    exercise.performedName = performedName;
    exercise.usedAlternative = usedAlternative;
    exercise.caloriesBurned = caloriesBurned;
    exercise.timeTakenSeconds = timeTakenSeconds;
  } else {
    exercise.performedName = "";
    exercise.usedAlternative = false;
    exercise.caloriesBurned = 0;
    exercise.timeTakenSeconds = 0;
  }

  recomputeCompletion(session);
  await session.save();

  if (completed) {
    await WorkoutLog.create({
      user: userId,
      date: new Date(),
      exerciseName: performedName,
      sets,
      reps,
      durationMinutes,
      caloriesBurned,
      notes: `session:${session.location}|planned:${exercise.name}|timeSec:${timeTakenSeconds}${
        usedAlternative ? "|alt" : ""
      }`,
    });
  }

  return { success: true, session };
}

export async function addManualExerciseToToday(userId, payload) {
  const session = await getOrCreateTodaySession(userId);
  if (session.isFullyCompleted) {
    return {
      success: false,
      status: 400,
      message: "Today's workout is already completed. You can't add more exercises.",
    };
  }

  const name = String(payload.exerciseName || "").trim();
  if (!name) {
    return { success: false, status: 400, message: "exerciseName is required." };
  }

  const exists = session.exercises.some((ex) => ex.name.toLowerCase() === name.toLowerCase());
  if (exists) {
    return { success: false, status: 400, message: "That exercise is already in today's workout." };
  }

  session.exercises.push({
    name,
    sets: Number(payload.sets) || 0,
    reps: Number(payload.reps) || 0,
    durationMinutes: Number(payload.durationMinutes) || 0,
    restSeconds: Number(payload.restSeconds) || 60,
    alternatives: [],
    completed: false,
    source: "manual",
  });
  session.isRestDay = false;
  recomputeCompletion(session);
  await session.save();

  return { success: true, session };
}

export function serializeSession(session) {
  if (!session) return null;
  const obj = session.toObject ? session.toObject() : session;
  return {
    _id: obj._id,
    dateKey: obj.dateKey,
    dayName: obj.dayName,
    location: obj.location,
    isRestDay: obj.isRestDay,
    focus: obj.focus,
    notes: obj.notes,
    isFullyCompleted: obj.isFullyCompleted,
    completedAt: obj.completedAt,
    exercises: (obj.exercises || []).map((ex) => ({
      _id: ex._id,
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      durationMinutes: ex.durationMinutes,
      restSeconds: ex.restSeconds,
      alternatives: ex.alternatives || [],
      completed: Boolean(ex.completed),
      completedAt: ex.completedAt || null,
      performedName: ex.performedName || "",
      usedAlternative: Boolean(ex.usedAlternative),
      caloriesBurned: Number(ex.caloriesBurned) || 0,
      timeTakenSeconds: Number(ex.timeTakenSeconds) || 0,
      source: ex.source || "plan",
    })),
  };
}
