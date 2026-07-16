import { Router } from "express";
import authRoutes from "../modules/auth/auth.routes.js";
import onboardingRoutes from "../modules/onboarding/onboarding.routes.js";
import healthRoutes from "../modules/health/health.routes.js";
import dashboardRoutes from "../modules/dashboard/dashboard.routes.js";
import workoutsRoutes from "../modules/workouts/workouts.routes.js";
import dietRoutes from "../modules/diet/diet.routes.js";
import waterRoutes from "../modules/water/water.routes.js";
import weightRoutes from "../modules/weight/weight.routes.js";
import aiRoutes from "../modules/ai/ai.routes.js";
import plansRoutes from "../modules/plans/plans.routes.js";
import systemRoutes from "../modules/system/system.routes.js";

const router = Router();

// Public probes first (before authenticated /health/* metrics)
router.use(systemRoutes);
router.use("/auth", authRoutes);
router.use("/onboarding", onboardingRoutes);
router.use("/health", healthRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/workouts", workoutsRoutes);
router.use("/diet", dietRoutes);
router.use("/water", waterRoutes);
router.use("/weight", weightRoutes);
router.use("/ai", aiRoutes);
router.use("/plans", plansRoutes);

export default router;
