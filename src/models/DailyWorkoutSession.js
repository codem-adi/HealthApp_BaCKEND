import mongoose from "mongoose";

const sessionExerciseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    sets: { type: Number, default: 0 },
    reps: { type: Number, default: 0 },
    durationMinutes: { type: Number, default: 0 },
    restSeconds: { type: Number, default: 60 },
    alternatives: [
      {
        name: String,
        sets: Number,
        reps: Number,
        durationMinutes: Number,
        reason: String,
      },
    ],
    completed: { type: Boolean, default: false },
    completedAt: { type: Date },
    /** What the user actually performed (planned name or an alternative). */
    performedName: { type: String, default: "" },
    usedAlternative: { type: Boolean, default: false },
    caloriesBurned: { type: Number, default: 0 },
    timeTakenSeconds: { type: Number, default: 0 },
    source: { type: String, enum: ["plan", "manual"], default: "plan" },
  },
  { _id: true }
);

const dailyWorkoutSessionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    dateKey: { type: String, required: true }, // YYYY-MM-DD local calendar day
    date: { type: Date, required: true },
    dayName: { type: String },
    location: { type: String, enum: ["home", "gym", "ground"], default: "gym" },
    isRestDay: { type: Boolean, default: false },
    focus: { type: String, default: "" },
    notes: { type: String, default: "" },
    exercises: [sessionExerciseSchema],
    isFullyCompleted: { type: Boolean, default: false },
    completedAt: { type: Date },
  },
  { timestamps: true }
);

dailyWorkoutSessionSchema.index({ user: 1, dateKey: 1 }, { unique: true });

export const DailyWorkoutSession = mongoose.model("DailyWorkoutSession", dailyWorkoutSessionSchema);
export default DailyWorkoutSession;
