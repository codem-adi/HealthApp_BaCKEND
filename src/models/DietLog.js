import mongoose from "mongoose";

const dietLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: Date, default: Date.now },
    mealType: {
      type: String,
      enum: ["breakfast", "lunch", "dinner", "snack"],
      default: "snack",
    },
    foodName: { type: String, required: true },
    quantity: { type: String, default: "1 serving" },
    calories: { type: Number, default: 0 },
    proteinG: { type: Number, default: 0 },
    carbsG: { type: Number, default: 0 },
    fatG: { type: Number, default: 0 },
    /** veg | nonveg when logged from today's plan (for cross-tab sync labels). */
    dietChoice: { type: String, default: "" },
  },
  { timestamps: true }
);

export const DietLog = mongoose.model("DietLog", dietLogSchema);
export default DietLog;
