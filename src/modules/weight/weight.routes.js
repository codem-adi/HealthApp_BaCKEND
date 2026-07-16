import { Router } from "express";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { listWeights, logWeight, todayWeight } from "./weight.controller.js";

const router = Router();

router.use(authRequired);
router.post("/log", asyncHandler(logWeight));
router.get("/logs", asyncHandler(listWeights));
router.get("/today", asyncHandler(todayWeight));

export default router;
