import { Router } from "express";
import mongoose from "mongoose";

import {
  createResource,
  getAllResources,
  getResourceById,
  getOrganizationResources,
  updateResource,
  archiveResource,
  updateResourceStatus,
} from "./resource.controller.js";

import { isAuthenticated } from
  "../../middlewares/auth.middleware.js";

import { authorizeOrganization } from
  "../../middlewares/organization.middleware.js";

import { upload } from
  "../../middlewares/upload.middleware.js";

const router = Router();

// Validate resource ID

router.param("id", (_req, res, next, id) => {
  if (!mongoose.isObjectIdOrHexString(id)) {
    res.status(400).json({
      success: false,
      message: "Invalid resource ID",
    });
    return;
  }

  res.locals.resourceId = id;

  next();
});

// Public routes

router.get("/", getAllResources);

// Protected organization routes

router.post(
  "/organization/:organizationId",
  isAuthenticated,
  authorizeOrganization("owner", "resource_manager"),
  upload.array("images", 5),
  createResource
);

router.get(
  "/organization/:organizationId",
  isAuthenticated,
  authorizeOrganization(
    "owner",
    "resource_manager",
    "procurement_manager"
  ),
  getOrganizationResources
);

router.patch(
  "/organization/:organizationId/:id",
  isAuthenticated,
  authorizeOrganization("owner", "resource_manager"),
  updateResource
);

router.delete(
  "/organization/:organizationId/:id",
  isAuthenticated,
  authorizeOrganization("owner", "resource_manager"),
  archiveResource
);

router.patch(
  "/organization/:organizationId/:id/status",
  isAuthenticated,
  authorizeOrganization("owner", "resource_manager"),
  updateResourceStatus
);

// Public resource details

router.get("/:id", getResourceById);

export default router;