import mongoose from "mongoose";

const aiLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    purpose: {
      type: String,
      enum: ["plan_generation", "workout_plan", "diet_suggestions", "coach_chat", "progress_sync", "other"],
      default: "other",
    },
    provider: { type: String, default: "gemini" },
    prompt: { type: String, required: true },
    response: { type: String, default: "" },
    success: { type: Boolean, default: false },
    parsedJson: { type: mongoose.Schema.Types.Mixed },
    errorMessage: { type: String },
  },
  { timestamps: true }
);

export const AILog = mongoose.model("AILog", aiLogSchema);
export default AILog;
