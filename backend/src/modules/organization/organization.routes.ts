import { Router } from "express";

import {
  createOrganization,
  getMyOrganizations,
  getOrganization,
  updateOrganization,
} from "./organization.controller.js";

import { isAuthenticated } from
  "../../middlewares/auth.middleware.js";

import { authorizeOrganization } from
  "../../middlewares/organization.middleware.js";

const router = Router();

router.use(isAuthenticated);

router.post("/", createOrganization);

router.get("/my", getMyOrganizations);

router.get(
  "/:organizationId",
  authorizeOrganization(
    "owner",
    "resource_manager",
    "procurement_manager"
  ),
  getOrganization
);

router.patch(
  "/:organizationId",
  authorizeOrganization("owner"),
  updateOrganization
);

export default router;