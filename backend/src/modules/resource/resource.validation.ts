import { z } from "zod";

import {
  resourceCategories,
  resourceConditions,
  rentalModes,
} from "./resource.types.js";

const priceSchema = z.number()
  .int()
  .nonnegative()
  .max(100000000);

const pricingSchema = z.object({
  hourly: priceSchema.optional(),

  daily: priceSchema.min(1),

  weekly: priceSchema.optional(),

  monthly: priceSchema.optional(),

  securityDeposit: priceSchema.default(0),

  negotiable: z.boolean().default(false),
}).strict();

const addressSchema = z.object({
  street: z.string().trim().min(2).max(250),

  city: z.string().trim().min(2).max(100),

  state: z.string().trim().min(2).max(100),

  pincode: z.string().regex(/^[0-9]{6}$/),

  country: z.string().trim().default("India"),
}).strict();

const locationSchema = z.object({
  type: z.literal("Point"),

  coordinates: z.tuple([
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
  ]),
}).strict();

const specificationKey = z.string()
  .trim()
  .min(1)
  .max(50)
  .regex(/^[a-zA-Z0-9 _-]+$/)
  .refine(
    (key) =>
      !["__proto__", "constructor", "prototype"]
        .includes(key),
    "Invalid specification key"
  );

const specificationsSchema = z.record(
  specificationKey,
  z.string().trim().max(200)
);

const resourceFields = z.object({
  name: z.string().trim().min(3).max(150),

  description: z.string().trim().min(20).max(3000),

  category: z.enum(resourceCategories),

  manufacturer: z.string().trim().max(100).optional(),

  modelNumber: z.string().trim().max(100).optional(),

  manufacturingYear: z.number()
    .int()
    .min(1900)
    .max(new Date().getFullYear())
    .optional(),

  condition: z.enum(resourceConditions),

  specifications: specificationsSchema.optional(),

  pricing: pricingSchema,

  rentalMode: z.enum(rentalModes).default("on_site"),

  minimumRentalDays: z.number().int().min(1).default(1),

  maximumRentalDays: z.number().int().min(1).default(30),

  operatorAvailable: z.boolean().default(false),

  operatorCharges: priceSchema.default(0),

  deliveryAvailable: z.boolean().default(false),

  deliveryCharges: priceSchema.default(0),

  address: addressSchema,

  location: locationSchema,
}).strict();

export const createResourceSchema = resourceFields.refine(
  (data) =>
    data.maximumRentalDays >= data.minimumRentalDays,
  {
    message: "Maximum rental days must be greater than or equal to minimum rental days",
    path: ["maximumRentalDays"],
  }
);

export const updateResourceSchema = z.object(
  Object.fromEntries(
    Object.entries(resourceFields.shape).map(
      ([key, schema]) => [key, schema.optional()]
    )
  ) as {
    [K in keyof typeof resourceFields.shape]:
      z.ZodOptional<(typeof resourceFields.shape)[K]>
  }
).strict().refine(
  (data) => Object.keys(data).length > 0,
  "At least one field is required"
);

export type CreateResourceInput = z.infer<
  typeof createResourceSchema
>;

export type UpdateResourceInput = z.infer<
  typeof updateResourceSchema
>;

// Search Validation

export const resourceQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),

  category: z.enum(resourceCategories).optional(),

  condition: z.enum(resourceConditions).optional(),

  city: z.string().trim().max(100).optional(),

  minPrice: z.coerce.number().min(0).optional(),

  maxPrice: z.coerce.number().min(0).optional(),

  minRating: z.coerce.number().min(0).max(5).optional(),

  operatorAvailable: z.enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),

  deliveryAvailable: z.enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),

  rentalMode: z.enum(rentalModes).optional(),

  sort: z.enum([
    "latest",
    "oldest",
    "price_asc",
    "price_desc",
    "rating",
    "popular",
    "most_rented",
  ]).default("latest"),

  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number()
    .int()
    .min(1)
    .max(50)
    .default(12),

}).strict().refine(
  (data) => {
    if (
      data.minPrice !== undefined &&
      data.maxPrice !== undefined
    ) {
      return data.minPrice <= data.maxPrice;
    }

    return true;
  },
  {
    message: "Minimum price cannot exceed maximum price",
    path: ["minPrice"],
  }
);

export type ResourceQueryInput = z.infer<
  typeof resourceQuerySchema
>;