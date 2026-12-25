import type { Request, Response } from "express";
import { z } from "zod";

import {
  createResourceSchema,
  resourceQuerySchema,
  updateResourceSchema,
} from "./resource.validation.js";

import {
  createResourceService,
  getAllResourcesService,
  getResourceByIdService,
  getOrganizationResourcesService,
  updateResourceService,
  archiveResourceService,
  updateResourceStatusService,
} from "./resource.service.js";

import { parseFormData } from
  "../../utils/parseFormData.js";

//   Create Resource Controller
export const createResource = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const data = parseFormData(req.body?.data);

    const result = createResourceSchema.safeParse(data);

    if (!result.success) {
      res.status(400).json({
        success: false,
        errors: result.error.issues,
      });
      return;
    }

    const files = req.files;

    if (!Array.isArray(files) || files.length === 0) {
      res.status(400).json({
        success: false,
        message: "At least one image is required",
      });
      return;
    }

    const resource = await createResourceService(
      result.data,
      res.locals.organizationId,
      res.locals.userId,
      files
    );

    res.status(201).json({
      success: true,
      message: "Resource created successfully",
      resource,
    });

  } catch (error) {
    console.error("Resource creation failed:", error);

    res.status(500).json({
      success: false,
      message: "Failed to create resource",
    });
  }
};

// Get All Resources Controller
export const getAllResources = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = resourceQuerySchema.safeParse(
      req.query
    );

    if (!result.success) {
      res.status(400).json({
        success: false,
        errors: result.error.issues,
      });
      return;
    }

    const data = await getAllResourcesService(
      result.data
    );

    res.status(200).json({
      success: true,
      count: data.resources.length,
      ...data,
    });

  } catch (error) {
    console.error("Resource search error:", error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch resources",
    });
  }
};

// Get Single Resource Controller
export const getResourceById = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const resource = await getResourceByIdService(
      res.locals.resourceId
    );

    if (!resource) {
      res.status(404).json({
        success: false,
        message: "Resource not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      resource,
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch resource",
    });
  }
};

// Get Organization Resources Controller
export const getOrganizationResources = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const resources =
      await getOrganizationResourcesService(
        res.locals.organizationId
      );

    res.status(200).json({
      success: true,
      count: resources.length,
      resources,
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Failed to fetch organization resources",
    });
  }
};

// Update Resource Controller
export const updateResource = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = updateResourceSchema.safeParse(
      req.body
    );

    if (!result.success) {
      res.status(400).json({
        success: false,
        errors: result.error.issues,
      });
      return;
    }

    const resource = await updateResourceService(
      res.locals.resourceId,
      res.locals.organizationId,
      result.data
    );

    if (!resource) {
      res.status(404).json({
        success: false,
        message: "Resource not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Resource updated successfully",
      resource,
    });

  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        success: false,
        errors: error.issues,
      });
      return;
    }

    console.error(error);

    res.status(500).json({
      success: false,
      message: "Failed to update resource",
    });
  }
};

// Archive Resource Controller
export const archiveResource = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const resource = await archiveResourceService(
      res.locals.resourceId,
      res.locals.organizationId
    );

    if (!resource) {
      res.status(404).json({
        success: false,
        message: "Resource not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Resource archived successfully",
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Failed to archive resource",
    });
  }
};

// Update Resource Status Controller
export const updateResourceStatus = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const statusSchema = z.object({
      status: z.enum([
        "published",
        "paused",
        "draft",
      ]),
    }).strict();

    const result = statusSchema.safeParse(req.body);

    if (!result.success) {
      res.status(400).json({
        success: false,
        errors: result.error.issues,
      });
      return;
    }

    const resource =
      await updateResourceStatusService(
        res.locals.resourceId,
        res.locals.organizationId,
        result.data.status
      );

    if (!resource) {
      res.status(404).json({
        success: false,
        message: "Resource not found",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Resource status updated successfully",
      resource,
    });

  } catch (error) {
    console.error(error);

    res.status(500).json({
      success: false,
      message: "Failed to update status",
    });
  }
};