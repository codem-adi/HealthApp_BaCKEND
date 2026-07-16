import { Router } from "express";
import { summary } from "./dashboard.controller.js";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.use(authRequired);
router.get("/summary", asyncHandler(summary));

export default router;
