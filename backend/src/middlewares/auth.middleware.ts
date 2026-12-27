import jwt from "jsonwebtoken";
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
    const claims = jwt.decode(token);
    const issued = claims && typeof claims === "object" ? claims.iat : undefined;
    const user = await User.exists({
      _id: userId,
      isActive: true,
      $or: [
        { tokensValidFrom: { $exists: false } },
        { tokensValidFrom: { $lte: issued ?? 0 } },
      ],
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