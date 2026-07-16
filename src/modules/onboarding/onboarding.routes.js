import { Router } from "express";
import { saveProfile, saveGoal, status } from "./onboarding.controller.js";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.use(authRequired);
router.post("/profile", asyncHandler(saveProfile));
router.post("/goals", asyncHandler(saveGoal));
router.get("/status", asyncHandler(status));

export default router;
