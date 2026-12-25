import { Schema, model } from "mongoose";

export const organizationRoles = [
  "owner",
  "resource_manager",
  "procurement_manager",
] as const;

export type OrganizationRole =
  (typeof organizationRoles)[number];

const membershipSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    organization: {
      type: Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
    },

    role: {
      type: String,
      enum: organizationRoles,
      required: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

membershipSchema.index(
  { user: 1, organization: 1 },
  { unique: true }
);

const Membership = model(
  "Membership",
  membershipSchema
);

export default Membership;