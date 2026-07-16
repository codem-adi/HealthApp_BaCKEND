import { Router } from "express";
import { chat, history, status } from "./ai.controller.js";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.use(authRequired);
router.get("/status", asyncHandler(status));
router.post("/chat", asyncHandler(chat));
router.get("/conversations", asyncHandler(history));

export default router;
