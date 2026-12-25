import { z } from "zod";

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(100),

  description: z.string().trim().max(1000).optional(),

  industryType: z.string().trim().min(2).max(100),

  businessEmail: z.string().trim().email().toLowerCase(),

  phoneNumber: z.string().regex(/^[0-9]{10}$/),

  website: z.string().url().optional(),

  gstNumber: z.string().trim().length(15).optional(),

  address: z.object({
    street: z.string().trim().min(2),

    city: z.string().trim().min(2),

    state: z.string().trim().min(2),

    pincode: z.string().regex(/^[0-9]{6}$/),

    country: z.string().trim().default("India"),
  }).strict(),

}).strict();

export const updateOrganizationSchema =
  createOrganizationSchema
    .omit({ gstNumber: true })
    .partial()
    .refine(
      (data) => Object.keys(data).length > 0,
      "At least one field is required"
    );

export type CreateOrganizationInput = z.infer<
  typeof createOrganizationSchema
>;

export type UpdateOrganizationInput = z.infer<
  typeof updateOrganizationSchema
>;