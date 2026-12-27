import { Schema, model } from "mongoose";

import {
  resourceCategories,
  resourceConditions,
  rentalModes,
  listingStatuses,
} from "./resource.types.js";

const imageSchema = new Schema(
  {
    public_id: {
      type: String,
      required: true,
    },

    url: {
      type: String,
      required: true,
    },
  },
  {
    _id: false,
  }
);

const resourceSchema = new Schema(
  {
    // Ownership

    organization: {
      type: Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
      index: true,
    },

    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // Basic information

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 150,
    },

    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 20,
      maxlength: 3000,
    },

    category: {
      type: String,
      enum: resourceCategories,
      required: true,
    },

    manufacturer: {
      type: String,
      trim: true,
    },

    modelNumber: {
      type: String,
      trim: true,
    },

    manufacturingYear: {
      type: Number,
      min: 1900,
    },

    condition: {
      type: String,
      enum: resourceConditions,
      required: true,
    },

    // Dynamic technical specifications

    specifications: {
      type: Map,
      of: String,
      default: {},
    },

    // Resource images

    images: {
      type: [imageSchema],
      validate: {
        validator: (images: unknown[]) =>
          images.length >= 1 && images.length <= 5,

        message: "Provide between 1 and 5 images",
      },
    },

    // Rental pricing in INR

    pricing: {
      hourly: {
        type: Number,
        min: 0,
      },

      daily: {
        type: Number,
        required: true,
        min: 1,
      },

      weekly: {
        type: Number,
        min: 0,
      },

      monthly: {
        type: Number,
        min: 0,
      },

      securityDeposit: {
        type: Number,
        default: 0,
        min: 0,
      },

      negotiable: {
        type: Boolean,
        default: false,
      },
    },

    // Rental options

    rentalMode: {
      type: String,
      enum: rentalModes,
      default: "on_site",
    },

    minimumRentalDays: {
      type: Number,
      default: 1,
      min: 1,
    },

    maximumRentalDays: {
      type: Number,
      default: 30,
      min: 1,
    },

    operatorAvailable: {
      type: Boolean,
      default: false,
    },

    operatorCharges: {
      type: Number,
      default: 0,
      min: 0,
    },

    deliveryAvailable: {
      type: Boolean,
      default: false,
    },

    deliveryCharges: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Address

    address: {
      street: {
        type: String,
        required: true,
      },

      city: {
        type: String,
        required: true,
        trim: true,
      },

      state: {
        type: String,
        required: true,
      },

      pincode: {
        type: String,
        required: true,
      },

      country: {
        type: String,
        default: "India",
      },
    },

    // GeoJSON location

    location: {
      type: {
        type: String,
        enum: ["Point"],
        required: true,
      },

      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator: (value: number[]) =>
            value.length === 2 &&
            value[0] >= -180 &&
            value[0] <= 180 &&
            value[1] >= -90 &&
            value[1] <= 90,

          message: "Invalid coordinates",
        },
      },
    },

    // Listing management
    adminHidden: { type: Boolean, select: false },

    status: {
      type: String,
      enum: listingStatuses,
      default: "draft",
    },

    isUnderMaintenance: {
      type: Boolean,
      default: false,
    },

    // Analytics

    views: {
      type: Number,
      default: 0,
    },

    totalBookings: {
      type: Number,
      default: 0,
    },

    averageRating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },

    totalReviews: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

// Text search index

resourceSchema.index({
  name: "text",
  description: "text",
  manufacturer: "text",
});

// Geospatial index

resourceSchema.index({
  location: "2dsphere",
});

// Marketplace filtering index

resourceSchema.index({
  status: 1,
  category: 1,
  "pricing.daily": 1,
});

// Organization dashboard index

resourceSchema.index({
  organization: 1,
  status: 1,
  createdAt: -1,
});

const Resource = model("Resource", resourceSchema);

export default Resource;