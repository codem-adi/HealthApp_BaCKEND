import { Router } from "express";
import {
  createLog,
  listLogs,
  searchExercises,
  suggestedExercises,
  dailyWorkoutPlan,
  weeklySchedule,
  getTodaySession,
  changeTodayLocation,
  completeTodayExercise,
  addTodayExercise,
} from "./workouts.controller.js";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.use(authRequired);
router.get("/exercises", asyncHandler(searchExercises));
router.get("/suggestions", asyncHandler(suggestedExercises));
router.get("/plan/today", asyncHandler(dailyWorkoutPlan));
router.get("/plan/weekly", asyncHandler(weeklySchedule));
router.get("/session/today", asyncHandler(getTodaySession));
router.patch("/session/today/location", asyncHandler(changeTodayLocation));
router.post("/session/today/complete", asyncHandler(completeTodayExercise));
router.post("/session/today/exercises", asyncHandler(addTodayExercise));
router.get("/logs", asyncHandler(listLogs));
router.post("/logs", asyncHandler(createLog));

export default router;
