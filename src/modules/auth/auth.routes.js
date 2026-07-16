import { Router } from "express";
import { signup, login, requestOtp, verifyOtp, me } from "./auth.controller.js";
import { authRequired } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";

const router = Router();

router.post("/signup", asyncHandler(signup));
router.post("/login", asyncHandler(login));
router.post("/request-otp", asyncHandler(requestOtp));
router.post("/verify-otp", asyncHandler(verifyOtp));
router.get("/me", authRequired, asyncHandler(me));

export default router;
