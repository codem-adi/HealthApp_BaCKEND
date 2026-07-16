import { WeightLog } from "../models/WeightLog.js";
import { HealthProfile } from "../models/HealthProfile.js";
import { startOfDay, endOfDay } from "../utils/date.js";

export function weightDateKey(date = new Date()) {
  const d = startOfDay(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * One weight entry per user per calendar day — updates if it already exists.
 */
export async function upsertDailyWeight(userId, { weightKg, waistCm, notes, source, date } = {}) {
  const numericWeight = Number(weightKg);
  if (!numericWeight || Number.isNaN(numericWeight) || numericWeight < 25 || numericWeight > 300) {
    throw Object.assign(new Error("A valid weightKg is required."), { status: 400 });
  }

  const entryDate = date ? new Date(date) : new Date();
  if (Number.isNaN(entryDate.getTime())) {
    throw Object.assign(new Error("Invalid date."), { status: 400 });
  }

  const dayStart = startOfDay(entryDate);
  const dayEnd = endOfDay(entryDate);
  const dateKey = weightDateKey(entryDate);
  const payload = {
    weightKg: Number(numericWeight.toFixed(1)),
    notes: notes || "",
    date: dayStart,
    dateKey,
    source: ["post_workout", "manual", "onboarding"].includes(source) ? source : "manual",
  };
  if (waistCm != null && waistCm !== "") {
    payload.waistCm = Number(waistCm);
  }

  let log = await WeightLog.findOne({
    user: userId,
    date: { $gte: dayStart, $lte: dayEnd },
  }).sort({ updatedAt: -1, date: -1 });

  if (!log && dateKey) {
    log = await WeightLog.findOne({ user: userId, dateKey });
  }

  if (log) {
    log.weightKg = payload.weightKg;
    log.notes = payload.notes;
    log.date = payload.date;
    log.dateKey = payload.dateKey;
    log.source = payload.source;
    if (payload.waistCm != null) log.waistCm = payload.waistCm;
    await log.save();
  } else {
    log = await WeightLog.create({ user: userId, ...payload });
  }

  // Remove any other same-day duplicates left from older inserts
  await WeightLog.deleteMany({
    user: userId,
    _id: { $ne: log._id },
    $or: [{ dateKey }, { date: { $gte: dayStart, $lte: dayEnd } }],
  });

  await HealthProfile.findOneAndUpdate({ user: userId }, { weightKg: log.weightKg }, { upsert: false });

  return log;
}

/** Collapse multiple same-day rows to the latest one (newest-first input). */
export function dedupeWeightsByDay(logs = []) {
  const seen = new Set();
  const result = [];
  for (const log of logs) {
    const key = log.dateKey || weightDateKey(new Date(log.date));
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(log);
  }
  return result;
}
