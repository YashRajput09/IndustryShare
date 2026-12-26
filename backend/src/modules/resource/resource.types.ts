export const resourceCategories = [
  "manufacturing",
  "construction",
  "industrial_tools",
  "material_handling",
  "power_equipment",
  "testing_equipment",
  "agriculture",
  "other",
] as const;

export const resourceConditions = [
  "new",
  "excellent",
  "good",
  "fair",
] as const;

export const rentalModes = [
  "on_site",
  "off_site",
  "both",
] as const;

export const listingStatuses = [
  "draft",
  "published",
  "paused",
  "archived",
] as const;

export type ResourceCategory =
  (typeof resourceCategories)[number];

export type ResourceCondition =
  (typeof resourceConditions)[number];

export type RentalMode =
  (typeof rentalModes)[number];

export type ListingStatus =
  (typeof listingStatuses)[number];