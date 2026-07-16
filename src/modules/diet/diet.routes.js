import { Router } from "express";
import { createLog, updateLog, deleteLog, dailyLogs, calorieHistory, mealSuggestions, searchFoods } from "./diet.controller.js";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.use(authRequired);
router.get("/logs/daily", asyncHandler(dailyLogs));
router.get("/logs/history", asyncHandler(calorieHistory));
router.get("/suggestions", asyncHandler(mealSuggestions));
router.get("/foods", asyncHandler(searchFoods));
router.post("/logs", asyncHandler(createLog));
router.patch("/logs/:id", asyncHandler(updateLog));
router.delete("/logs/:id", asyncHandler(deleteLog));

export default router;
