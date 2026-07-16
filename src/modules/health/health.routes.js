import { Router } from "express";
import { analysis, logMetrics } from "./health.controller.js";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.use(authRequired);
router.get("/analysis", asyncHandler(analysis));
router.post("/metrics", asyncHandler(logMetrics));

export default router;
