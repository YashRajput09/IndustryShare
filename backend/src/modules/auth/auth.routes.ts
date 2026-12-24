import { Router } from "express";

import {
  register,
  login,
  logout,
  getMe,
} from "./auth.controller.js";

import {
  isAuthenticated,
} from "../../middlewares/auth.middleware.js";

const router = Router();

router.post("/register", register);

router.post("/login", login);

router.post("/logout", logout);

router.get("/me", isAuthenticated, getMe);

export default router;