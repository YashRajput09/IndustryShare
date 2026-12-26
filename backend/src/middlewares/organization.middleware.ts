import type {
  Request,
  Response,
  NextFunction,
} from "express";

import mongoose from "mongoose";

import Membership from
  "../modules/membership/membership.model.js";

import Organization from
  "../modules/organization/organization.model.js";

import User from "../modules/user/user.model.js";

import type { OrganizationRole } from
  "../modules/membership/membership.model.js";

export const authorizeOrganization = (
  ...allowedRoles: OrganizationRole[]
) => {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const userId = res.locals.userId;
      const organizationId = req.params.organizationId;

      if (
        typeof organizationId !== "string" ||
        !mongoose.isObjectIdOrHexString(organizationId)
      ) {
        res.status(400).json({
          success: false,
          message: "Invalid organization ID",
        });
        return;
      }

      const [user, organization, membership] =
        await Promise.all([
          User.exists({
            _id: userId,
            isActive: true,
          }),

          Organization.exists({
            _id: organizationId,
            isActive: true,
          }),

          Membership.findOne({
            user: userId,
            organization: organizationId,
            isActive: true,
          }),
        ]);

      if (!user || !organization || !membership) {
        res.status(403).json({
          success: false,
          message: "Organization access denied",
        });
        return;
      }

      if (!allowedRoles.includes(membership.role)) {
        res.status(403).json({
          success: false,
          message: "Insufficient permissions",
        });
        return;
      }

      res.locals.organizationId = organizationId;
      res.locals.organizationRole = membership.role;

      next();

    } catch {
      res.status(500).json({
        success: false,
        message: "Authorization failed",
      });
    }
  };
};