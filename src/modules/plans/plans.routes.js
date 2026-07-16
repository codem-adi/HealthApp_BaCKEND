import { Router } from "express";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import {
  currentPlan,
  generatePlan,
  listAILogs,
  profileScore,
  profileScoreStatus,
  progressStatus,
  syncProgress,
  todayPlan,
} from "./plans.controller.js";

const router = Router();

router.use(authRequired);
router.post("/generate", asyncHandler(generatePlan));
router.get("/current", asyncHandler(currentPlan));
router.get("/today", asyncHandler(todayPlan));
router.get("/profile-score/status", asyncHandler(profileScoreStatus));
router.post("/profile-score", asyncHandler(profileScore));
router.get("/progress-status", asyncHandler(progressStatus));
router.post("/sync-progress", asyncHandler(syncProgress));
router.get("/ai-logs", asyncHandler(listAILogs));

export default router;
