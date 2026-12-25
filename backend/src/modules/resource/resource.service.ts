import Resource from "./resource.model.js";

import Organization from
  "../organization/organization.model.js";

import {
  uploadMultipleImages,
  deleteMultipleImages,
} from "../../utils/imageUpload.js";

import {
  createResourceSchema,
  type CreateResourceInput,
  type UpdateResourceInput,
} from "./resource.validation.js";

import type {
  ResourceQueryInput,
} from "./resource.validation.js";

const escapeRegex = (value: string): string => {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
};
// Create Resource
export const createResourceService = async (
  data: CreateResourceInput,
  organizationId: string,
  userId: string,
  files: Express.Multer.File[]
) => {
  const images = await uploadMultipleImages(
    files,
    `resources/${organizationId}`
  );

  const resource = new Resource({
    ...data,
    organization: organizationId,
    createdBy: userId,
    images,
    status: "draft",
  });

  try {
    await resource.validate();
  } catch (error) {
    await deleteMultipleImages(images);
    throw error;
  }

  await resource.save();

  return resource;
};

// all published Resources

export const getAllResourcesService = async (
  query: ResourceQueryInput
) => {
  const {
    search,
    category,
    condition,
    city,
    minPrice,
    maxPrice,
    minRating,
    operatorAvailable,
    deliveryAvailable,
    rentalMode,
    sort,
    page,
    limit,
  } = query;

  const skip = (page - 1) * limit;

  // Get active organizations

  const activeOrganizations = await Organization.find({
    isActive: true,
  })
    .select("_id")
    .lean();

  const organizationIds = activeOrganizations.map(
    (org) => org._id
  );

  // Base filter

  const filter = {
    status: "published" as const,

    isUnderMaintenance: false,

    organization: {
      $in: organizationIds,
    },

    // Keyword search

    ...(search && {
      $or: [
        {
          name: {
            $regex: escapeRegex(search),
            $options: "i",
          },
        },
        {
          description: {
            $regex: escapeRegex(search),
            $options: "i",
          },
        },
        {
          manufacturer: {
            $regex: escapeRegex(search),
            $options: "i",
          },
        },
        {
          modelNumber: {
            $regex: escapeRegex(search),
            $options: "i",
          },
        },
      ],
    }),

    // Category filter

    ...(category && { category }),

    // Condition filter

    ...(condition && { condition }),

    // City filter

    ...(city && {
      "address.city": {
        $regex: `^${escapeRegex(city)}$`,
        $options: "i",
      },
    }),

    // Price filter

    ...((minPrice !== undefined ||
      maxPrice !== undefined) && {
      "pricing.daily": {
        ...(minPrice !== undefined && {
          $gte: minPrice,
        }),

        ...(maxPrice !== undefined && {
          $lte: maxPrice,
        }),
      },
    }),

    // Rating filter

    ...(minRating !== undefined && {
      averageRating: {
        $gte: minRating,
      },
    }),

    // Operator filter

    ...(operatorAvailable !== undefined && {
      operatorAvailable,
    }),

    // Delivery filter

    ...(deliveryAvailable !== undefined && {
      deliveryAvailable,
    }),

    // Rental mode filter

    ...(rentalMode && {
      rentalMode: {
        $in: rentalMode === "both"
          ? ["both" as const]
          : [rentalMode, "both" as const],
      },
    }),
  };

  // Sorting

  const sortOptions: Record<string, 1 | -1> = {};

  switch (sort) {
    case "price_asc":
      sortOptions["pricing.daily"] = 1;
      break;

    case "price_desc":
      sortOptions["pricing.daily"] = -1;
      break;

    case "rating":
      sortOptions.averageRating = -1;
      break;

    case "popular":
      sortOptions.views = -1;
      break;

    case "most_rented":
      sortOptions.totalBookings = -1;
      break;

    case "oldest":
      sortOptions.createdAt = 1;
      break;

    default:
      sortOptions.createdAt = -1;
  }

  // Stable pagination for equal values

  sortOptions._id = -1;

  // Execute queries

  const [resources, total] = await Promise.all([
    Resource.find(filter)
      .populate(
        "organization",
        "name logo verificationStatus"
      )
      .sort(sortOptions)
      .skip(skip)
      .limit(limit)
      .lean(),

    Resource.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    resources,

    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
};

// Get Single Resource
export const getResourceByIdService = async (
  resourceId: string
) => {
  const resource = await Resource.findOne({
    _id: resourceId,
    status: "published",
  })
    .populate({
      path: "organization",
      select: "name logo verificationStatus",
      match: { isActive: true },
    })
    .lean();

  if (!resource || !resource.organization) {
    return null;
  }

  await Resource.updateOne(
    { _id: resourceId },
    { $inc: { views: 1 } }
  );

  return {
    ...resource,
    views: resource.views + 1,
  };
};

// Get Organization Resources
export const getOrganizationResourcesService = async (
  organizationId: string
) => {
  return Resource.find({
    organization: organizationId,
    status: { $ne: "archived" },
  })
    .sort({ createdAt: -1 })
    .lean();
};

// Update Resource
export const updateResourceService = async (
  resourceId: string,
  organizationId: string,
  data: UpdateResourceInput
) => {
  const resource = await Resource.findOne({
    _id: resourceId,
    organization: organizationId,
    status: { $ne: "archived" },
  });

  if (!resource) {
    return null;
  }

  const current = resource.toObject({
    flattenMaps: true,
  });

  const mergedData = {
    name: current.name,
    description: current.description,
    category: current.category,
    manufacturer: current.manufacturer,
    modelNumber: current.modelNumber,
    manufacturingYear: current.manufacturingYear,
    condition: current.condition,
    specifications: current.specifications,
    pricing: current.pricing,
    rentalMode: current.rentalMode,
    minimumRentalDays: current.minimumRentalDays,
    maximumRentalDays: current.maximumRentalDays,
    operatorAvailable: current.operatorAvailable,
    operatorCharges: current.operatorCharges,
    deliveryAvailable: current.deliveryAvailable,
    deliveryCharges: current.deliveryCharges,
    address: current.address,
    location: current.location,

    ...data,
  };

  const validatedData =
    createResourceSchema.parse(mergedData);

  resource.set(validatedData);

  await resource.save();

  return resource;
};

// Archive Resource
export const archiveResourceService = async (
  resourceId: string,
  organizationId: string
) => {
  return Resource.findOneAndUpdate(
    {
      _id: resourceId,
      organization: organizationId,
      status: { $ne: "archived" },
    },
    {
      $set: {
        status: "archived",
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );
};

// Update Resource Status
export const updateResourceStatusService = async (
  resourceId: string,
  organizationId: string,
  status: "published" | "paused" | "draft"
) => {
  return Resource.findOneAndUpdate(
    {
      _id: resourceId,
      organization: organizationId,
      status: { $ne: "archived" },
    },
    {
      $set: { status },
    },
    {
      new: true,
      runValidators: true,
    }
  );
};

