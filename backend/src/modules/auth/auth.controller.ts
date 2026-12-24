import type { Request, Response } from "express";

import {
  registerSchema,
  loginSchema,
} from "./auth.validation.js";

import {
  registerService,
  loginService,
} from "./auth.service.js";

import {
  generateToken,
  setAuthCookie,
  clearAuthCookie,
} from "../../utils/jwt.js";

import User from "../user/user.model.js";

export const register = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = registerSchema.safeParse(req.body);

    if (!result.success) {
      res.status(400).json({
        success: false,
        errors: result.error.issues,
      });
      return;
    }

    const user = await registerService(result.data);

    if (!user) {
      res.status(409).json({
        success: false,
        message: "Email already registered",
      });
      return;
    }

    const token = generateToken(user._id.toString());

    setAuthCookie(res, token);

    res.status(201).json({
      success: true,
      message: "User registered successfully",
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
    });

  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      res.status(409).json({
        success: false,
        message: "Email already registered",
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Registration failed",
    });
  }
};

export const login = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = loginSchema.safeParse(req.body);

    if (!result.success) {
      res.status(400).json({
        success: false,
        errors: result.error.issues,
      });
      return;
    }

    const user = await loginService(result.data);

    if (!user) {
      res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
      return;
    }

    const token = generateToken(user._id.toString());

    setAuthCookie(res, token);

    res.status(200).json({
      success: true,
      message: "Login successful",
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
    });

  } catch {
    res.status(500).json({
      success: false,
      message: "Login failed",
    });
  }
};

export const logout = (
  _req: Request,
  res: Response
): void => {
  clearAuthCookie(res);

  res.status(200).json({
    success: true,
    message: "Logout successful",
  });
};

export const getMe = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const user = await User.findOne({
      _id: res.locals.userId,
      isActive: true,
    }).select("fullName email role profileImage isVerified");

    if (!user) {
      res.status(401).json({
        success: false,
        message: "User unavailable",
      });
      return;
    }

    res.status(200).json({
      success: true,
      user,
    });

  } catch {
    res.status(500).json({
      success: false,
      message: "Unable to retrieve user",
    });
  }
};