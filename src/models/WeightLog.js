import mongoose from "mongoose";

const weightLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    weightKg: { type: Number, required: true },
    waistCm: { type: Number },
    notes: { type: String, default: "" },
    date: { type: Date, default: Date.now },
    dateKey: { type: String }, // YYYY-MM-DD — one log per user per day
    source: { type: String, enum: ["post_workout", "manual", "onboarding"], default: "manual" },
  },
  { timestamps: true }
);

weightLogSchema.index({ user: 1, date: -1 });
weightLogSchema.index(
  { user: 1, dateKey: 1 },
  { unique: true, partialFilterExpression: { dateKey: { $type: "string" } } }
);

export const WeightLog = mongoose.model("WeightLog", weightLogSchema);
export default WeightLog;
