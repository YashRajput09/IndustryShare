import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import authRoutes from "./modules/auth/auth.routes.js";
import organizationRoutes from
  "./modules/organization/organization.routes.js";
import resourceRoutes from
  "./modules/resource/resource.routes.js";
import bookingRoutes from "./modules/booking/booking.routes.js";
import settingsRoutes from "./modules/settings/settings.routes.js";
import teamRoutes from "./modules/team/team.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import multer from "multer";

import type {
  Request,
  Response,
  NextFunction,
} from "express";

const app = express();

// Security headers
app.use(helmet());

// CORS configuration
app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
  })
);

// Request body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(
  (
    error: unknown,
    _req: Request,
    res: Response,
    next: NextFunction
  ) => {
    if (error instanceof multer.MulterError) {
      res.status(400).json({
        success: false,
        message: error.message,
      });
      return;
    }

    if (
      error instanceof Error &&
      error.message ===
        "Only JPG, PNG and WEBP images are allowed"
    ) {
      res.status(400).json({
        success: false,
        message: error.message,
      });
      return;
    }

    next(error);
  }
);

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/organizations", organizationRoutes);
app.use("/api/v1/resources", resourceRoutes);
app.use("/api/v1/bookings", bookingRoutes);
app.use("/api/v1/settings", settingsRoutes);
app.use("/api/v1/teams", teamRoutes);
app.use("/api/v1/admin", adminRoutes);

// Request logging
if (process.env.NODE_ENV === "development") {
  app.use(morgan("dev"));
}

// Health check
app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "IndustryShare API is running",
    timestamp: new Date().toISOString(),
  });
});

export default app;