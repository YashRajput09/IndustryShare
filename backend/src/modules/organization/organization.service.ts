import mongoose from "mongoose";

import Organization from "./organization.model.js";

import Membership from "../membership/membership.model.js";

import type {
  CreateOrganizationInput,
  UpdateOrganizationInput,
} from "./organization.validation.js";

// Create organization

export const createOrganizationService = async (
  userId: string,
  data: CreateOrganizationInput
) => {
  return mongoose.connection.transaction(
    async (session) => {
      const [organization] = await Organization.create(
        [
          {
            ...data,
            createdBy: userId,
          },
        ],
        { session }
      );

      await Membership.create(
        [
          {
            user: userId,
            organization: organization._id,
            role: "owner",
          },
        ],
        { session }
      );

      return organization;
    }
  );
};

// Get user's organizations

export const getMyOrganizationsService = async (
  userId: string
) => {
  const memberships = await Membership.find({
    user: userId,
    isActive: true,
  })
    .populate({
      path: "organization",
      match: { isActive: true },
    })
    .sort({ createdAt: -1 });

  return memberships.filter(
    (membership) => membership.organization !== null
  );
};

// Get organization details

export const getOrganizationService = async (
  organizationId: string
) => {
  return Organization.findOne({
    _id: organizationId,
    isActive: true,
  }).populate("createdBy", "fullName email");
};

// Update organization

export const updateOrganizationService = async (
  organizationId: string,
  data: UpdateOrganizationInput
) => {
  return Organization.findOneAndUpdate(
    {
      _id: organizationId,
      isActive: true,
    },
    {
      $set: {
        ...data,
        verificationStatus: "unverified",
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );
};