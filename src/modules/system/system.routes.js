import { Router } from "express";
import { ready } from "./system.controller.js";

const router = Router();

router.get("/ready", ready);

export default router;
