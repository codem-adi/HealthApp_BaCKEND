import { WeightLog } from "../../models/WeightLog.js";
import { HealthProfile } from "../../models/HealthProfile.js";
import { todayRange } from "../../utils/date.js";
import { upsertDailyWeight, dedupeWeightsByDay, weightDateKey } from "../../services/weightService.js";

export async function logWeight(req, res) {
  try {
    const { weightKg, waistCm, notes, date, source } = req.body || {};
    const log = await upsertDailyWeight(req.user.id, { weightKg, waistCm, notes, date, source });
    res.status(200).json({ success: true, log, updated: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ success: false, message: err.message || "Could not save weight." });
  }
}

export async function listWeights(req, res) {
  const limit = Math.min(Number(req.query.limit) || 60, 180);
  // Fetch extra so same-day duplicates can be collapsed and still fill the limit.
  const logs = await WeightLog.find({ user: req.user.id }).sort({ date: -1, updatedAt: -1 }).limit(limit * 3);
  const unique = dedupeWeightsByDay(logs).slice(0, limit);
  res.json({ success: true, logs: unique });
}

export async function todayWeight(req, res) {
  const { start, end } = todayRange();
  const log = await WeightLog.findOne({
    user: req.user.id,
    date: { $gte: start, $lte: end },
  }).sort({ updatedAt: -1, date: -1 });

  const profile = await HealthProfile.findOne({ user: req.user.id });
  res.json({
    success: true,
    log,
    fallbackWeightKg: profile?.weightKg ?? null,
    dateKey: weightDateKey(),
    message: log
      ? "Today's measurement saved."
      : "No measurement today — previous weight will be considered.",
  });
}
