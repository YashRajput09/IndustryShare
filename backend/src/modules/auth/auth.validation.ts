import { z } from "zod";

const passwordSchema = z
  .string()
  .min(12, "Password must contain at least 12 characters")
  .refine(
    (password) => Buffer.byteLength(password, "utf8") <= 72,
    "Password must not exceed 72 bytes"
  );

export const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),

  email: z.string().trim().email().toLowerCase(),

  password: passwordSchema,

  phoneNumber: z.string()
    .regex(/^[0-9]{10}$/, "Invalid mobile number")
    .optional(),
}).strict();

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: passwordSchema,
}).strict();

export type RegisterInput = z.infer<typeof registerSchema>;

export type LoginInput = z.infer<typeof loginSchema>;