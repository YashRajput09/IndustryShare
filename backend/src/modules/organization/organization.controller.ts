import type { Request, Response } from "express";

import {
  createOrganizationSchema,
  updateOrganizationSchema,
} from "./organization.validation.js";

import {
  createOrganizationService,
  getMyOrganizationsService,
  getOrganizationService,
  updateOrganizationService,
} from "./organization.service.js";

// Create organization

export const createOrganization = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = createOrganizationSchema.safeParse(
      req.body
    );

    if (!result.success) {
      res.status(400).json({
        success: false,
        errors: result.error.issues,
      });
      return;
    }

    const organization = await createOrganizationService(
      res.locals.userId,
      result.data
    );

    res.status(201).json({
      success: true,
      message: "Organization created successfully",
      organization,
    });

  } catch {
    res.status(500).json({
      success: false,
      message: "Failed to create organization",
    });
  }
};

// Get my organizations

export const getMyOrganizations = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const organizations =
      await getMyOrganizationsService(
        res.locals.userId
      );

    res.status(200).json({
      success: true,
      count: organizations.length,
      organizations,
    });

  } catch {
    res.status(500).json({
      success: false,
      message: "Failed to fetch organizations",
    });
  }
};

// Get organization by ID

export const getOrganization = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const organization = await getOrganizationService(
      res.locals.organizationId
    );

    if (!organization) {
      res.status(404).json({
        success: false,
        message: "Organization not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      organization,
    });

  } catch {
    res.status(500).json({
      success: false,
      message: "Failed to fetch organization",
    });
  }
};

// Update organization

export const updateOrganization = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = updateOrganizationSchema.safeParse(
      req.body
    );

    if (!result.success) {
      res.status(400).json({
        success: false,
        errors: result.error.issues,
      });
      return;
    }

    const organization =
      await updateOrganizationService(
        res.locals.organizationId,
        result.data
      );

    if (!organization) {
      res.status(404).json({
        success: false,
        message: "Organization not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Organization updated successfully",
      organization,
    });

  } catch {
    res.status(500).json({
      success: false,
      message: "Failed to update organization",
    });
  }
};