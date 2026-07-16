import mongoose from "mongoose";

const alternativeExerciseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    reason: { type: String, default: "" },
    sets: { type: Number, default: 0 },
    reps: { type: Number, default: 0 },
    durationMinutes: { type: Number, default: 0 },
    restSeconds: { type: Number, default: 60 },
  },
  { _id: false }
);

const exerciseSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    sets: { type: Number, default: 0 },
    reps: { type: Number, default: 0 },
    durationMinutes: { type: Number, default: 0 },
    restSeconds: { type: Number, default: 60 },
    alternatives: { type: [alternativeExerciseSchema], default: [] },
  },
  { _id: false }
);

const locationWorkoutSchema = new mongoose.Schema(
  {
    focus: { type: String, default: "" },
    exercises: { type: [exerciseSchema], default: [] },
  },
  { _id: false }
);

const dayScheduleSchema = new mongoose.Schema(
  {
    day: {
      type: String,
      enum: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
      required: true,
    },
    isRestDay: { type: Boolean, default: false },
    focus: { type: String, default: "" },
    notes: { type: String, default: "" },
    locationOptions: {
      home: { type: locationWorkoutSchema, default: undefined },
      gym: { type: locationWorkoutSchema, default: undefined },
      ground: { type: locationWorkoutSchema, default: undefined },
    },
  },
  { _id: false }
);

const mealSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    items: { type: [String], default: [] },
    caloriesApprox: { type: Number, default: 0 },
  },
  { _id: false }
);

const dayDietSchema = new mongoose.Schema(
  {
    day: {
      type: String,
      enum: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
      required: true,
    },
    dailyCaloriesTarget: { type: Number, default: 0 },
    notes: { type: String, default: "" },
    veg: { type: [mealSchema], default: [] },
    nonveg: { type: [mealSchema], default: [] },
    // Legacy single meal list
    meals: { type: [mealSchema], default: [] },
  },
  { _id: false }
);

const profileScoreSchema = new mongoose.Schema(
  {
    scoredAt: { type: Date, default: Date.now },
    periodDays: { type: Number, default: 15 },
    score: { type: Number, default: 0 },
    feedback: { type: String, default: "" },
    strengths: { type: [String], default: [] },
    improvements: { type: [String], default: [] },
    stats: { type: mongoose.Schema.Types.Mixed },
  },
  { _id: true }
);

const userPlanSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: ["active", "archived"], default: "active" },
    provider: { type: String, default: "static" },
    planDurationWeeks: { type: Number, default: 4 },
    planDurationNote: { type: String, default: "" },
    summary: { type: String, default: "" },
    dietPlan: {
      dailyCaloriesTarget: { type: Number, default: 0 },
      hydrationLiters: { type: Number, default: 2.5 },
      notes: { type: String, default: "" },
      weeklyMeals: { type: [dayDietSchema], default: [] },
      meals: { type: [mealSchema], default: [] },
    },
    activityPlan: {
      weeklySchedule: { type: [dayScheduleSchema], default: [] },
    },
    profileScores: { type: [profileScoreSchema], default: [] },
    lastProfileScoreAt: { type: Date },
    // Kept for older clients; prefer profileScores / lastProfileScoreAt.
    progressReviews: { type: [mongoose.Schema.Types.Mixed], default: [] },
    lastProgressSyncAt: { type: Date },
    sourceProfileSnapshot: { type: mongoose.Schema.Types.Mixed },
    aiLog: { type: mongoose.Schema.Types.ObjectId, ref: "AILog" },
  },
  { timestamps: true }
);

userPlanSchema.index({ user: 1, status: 1, createdAt: -1 });

export const UserPlan = mongoose.model("UserPlan", userPlanSchema);
export default UserPlan;
