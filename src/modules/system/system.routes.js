import { Router } from "express";
import { health, ready } from "./system.controller.js";

const router = Router();

router.get("/health", health);
router.get("/ready", ready);

export default router;
