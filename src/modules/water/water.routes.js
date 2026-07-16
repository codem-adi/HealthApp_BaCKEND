import { Router } from "express";
import {
  logWater,
  dailyTotal,
  waterHistory,
  updateWaterLog,
  deleteWaterLog,
} from "./water.controller.js";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.use(authRequired);
router.get("/daily", asyncHandler(dailyTotal));
router.get("/history", asyncHandler(waterHistory));
router.post("/log", asyncHandler(logWater));
router.patch("/logs/:id", asyncHandler(updateWaterLog));
router.delete("/logs/:id", asyncHandler(deleteWaterLog));

export default router;
