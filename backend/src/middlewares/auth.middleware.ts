import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { verifyToken } from "../utils/jwt.js";

export const isAuthenticated = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    const token = req.cookies?.token;

    if (!token || typeof token !== "string") {
      res.status(401).json({
        success: false,
        message: "Please login first",
      });
      return;
    }

    const userId = verifyToken(token);

    res.locals.userId = userId;

    next();

  } catch {
    res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }
};