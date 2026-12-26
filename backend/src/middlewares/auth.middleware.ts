import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { verifyToken } from "../utils/jwt.js";
import User from "../modules/user/user.model.js";

export const isAuthenticated = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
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
    const user = await User.exists({
  _id: userId,
  isActive: true,
});

if (!user) {
  res.status(401).json({
    success: false,
    message: "Account unavailable",
  });
  return;
}
    res.locals.userId = userId;

    next();

  } catch {
    res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }
};