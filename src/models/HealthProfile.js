import mongoose from "mongoose";

const healthProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    heightCm: { type: Number },
    weightKg: { type: Number },
    age: { type: Number },
    gender: { type: String, enum: ["male", "female", "other"], default: "other" },
    activityLevel: {
      type: String,
      enum: ["sedentary", "light", "moderate", "active", "very_active"],
      default: "moderate",
    },
    conditions: { type: [String], default: [] },
    dietAvoids: { type: [String], default: [] },
    // Setup preference: what the user can eat. Day-of choice is veg vs nonveg in Diet tab.
    dietPreference: { type: String, enum: ["veg", "nonveg", "both"], default: "both" },
  },
  { timestamps: true }
);

export const HealthProfile = mongoose.model("HealthProfile", healthProfileSchema);
export default HealthProfile;
