import mongoose from "mongoose";

const waterLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: Date, default: Date.now },
    amountMl: { type: Number, required: true },
  },
  { timestamps: true }
);

export const WaterLog = mongoose.model("WaterLog", waterLogSchema);
export default WaterLog;
