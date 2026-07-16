import { WaterLog } from "../../models/WaterLog.js";
import { startOfDay, endOfDay, todayRange } from "../../utils/date.js";

const DEFAULT_DAILY_GOAL_ML = 2000;

export async function logWater(req, res) {
  const { amountMl, date } = req.body || {};
  if (typeof amountMl !== "number" || amountMl <= 0) {
    return res.status(400).json({ success: false, message: "amountMl (positive number) is required." });
  }

  const log = await WaterLog.create({
    user: req.user.id,
    amountMl,
    date: date ? new Date(date) : new Date(),
  });
  res.status(201).json({ success: true, log });
}

export async function updateWaterLog(req, res) {
  const { amountMl } = req.body || {};
  if (typeof amountMl !== "number" || amountMl <= 0) {
    return res.status(400).json({ success: false, message: "amountMl (positive number) is required." });
  }
  const log = await WaterLog.findOneAndUpdate(
    { _id: req.params.id, user: req.user.id },
    { amountMl },
    { new: true }
  );
  if (!log) return res.status(404).json({ success: false, message: "Water log not found." });
  res.json({ success: true, log });
}

export async function deleteWaterLog(req, res) {
  const log = await WaterLog.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!log) return res.status(404).json({ success: false, message: "Water log not found." });
  res.json({ success: true });
}

export async function dailyTotal(req, res) {
  const { start, end } = todayRange();
  const logs = await WaterLog.find({ user: req.user.id, date: { $gte: start, $lte: end } }).sort({ date: -1 });
  const totalMl = logs.reduce((sum, log) => sum + log.amountMl, 0);
  const goalMl = Number(req.query.goalMl) || DEFAULT_DAILY_GOAL_ML;
  const percent = Math.round((totalMl / goalMl) * 100);
  const extraMl = Math.max(0, totalMl - goalMl);

  res.json({
    success: true,
    totalMl,
    goalMl,
    percent: Math.min(100, percent),
    overPercent: Math.max(0, percent - 100),
    extraMl,
    isOverGoal: totalMl > goalMl,
    logs,
  });
}

export async function waterHistory(req, res) {
  const days = Math.min(Number(req.query.days) || 14, 90);
  const end = endOfDay(new Date());
  const start = startOfDay(new Date());
  start.setDate(start.getDate() - (days - 1));

  const logs = await WaterLog.find({
    user: req.user.id,
    date: { $gte: start, $lte: end },
  }).sort({ date: -1 });

  const byDay = new Map();
  for (const log of logs) {
    const d = startOfDay(log.date);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!byDay.has(key)) {
      byDay.set(key, { dateKey: key, totalMl: 0, logs: [] });
    }
    const bucket = byDay.get(key);
    bucket.totalMl += log.amountMl;
    bucket.logs.push(log);
  }

  const goalMl = DEFAULT_DAILY_GOAL_ML;
  const history = [...byDay.values()].map((day) => ({
    ...day,
    goalMl,
    extraMl: Math.max(0, day.totalMl - goalMl),
    isOverGoal: day.totalMl > goalMl,
  }));

  res.json({ success: true, goalMl, history, logs });
}
