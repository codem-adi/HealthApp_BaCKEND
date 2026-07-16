import mongoose from "mongoose";

const goalSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: ["weight_loss", "muscle_gain", "maintenance", "endurance"],
      required: true,
    },
    targetWeightKg: { type: Number },
    targetDate: { type: Date },
    status: { type: String, enum: ["active", "completed", "abandoned"], default: "active" },
  },
  { timestamps: true }
);

export const Goal = mongoose.model("Goal", goalSchema);
export default Goal;
