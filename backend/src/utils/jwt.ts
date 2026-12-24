import "dotenv/config";
import jwt from "jsonwebtoken";
import type { Response } from "express";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is missing");
}

const secret = JWT_SECRET;

export const generateToken = (userId: string): string => {
  return jwt.sign(
    { userId },
    secret,
    {
      algorithm: "HS256",
      expiresIn: "1h",
    }
  );
};

export const verifyToken = (token: string): string => {
  const decoded = jwt.verify(token, secret, {
    algorithms: ["HS256"],
  });

  if (
    typeof decoded === "string" ||
    typeof decoded.userId !== "string"
  ) {
    throw new Error("Invalid token");
  }

  return decoded.userId;
};

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

export const setAuthCookie = (
  res: Response,
  token: string
): void => {
  res.cookie("token", token, {
    ...cookieOptions,
    maxAge: 60 * 60 * 1000,
  });
};

export const clearAuthCookie = (res: Response): void => {
  res.clearCookie("token", cookieOptions);
};