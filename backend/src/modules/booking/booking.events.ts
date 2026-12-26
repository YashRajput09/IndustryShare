import { Schema, Types } from "mongoose";

export const messages = {
  requested: "New rental request",
  approved: "Rental request approved",
  rejected: "Rental request rejected",
  cancelled: "Renter cancelled the booking",
  completed: "Rental completed. You can now write a review",
  paid: "Demo payment received",
  refunded: "Demo payment refunded in full",
  deposit_returned: "Demo deposit returned",
  reviewed: "New verified rental review",
  review_edited: "Rental review updated",
  review_deleted: "Rental review removed"
};

export const eventSchema = new Schema({
  audience: { type: String, enum: ["provider", "renter"], required: true },
  kind: { type: String, enum: Object.keys(messages), required: true },
  createdAt: { type: Date, required: true },
  readBy: { type: [Schema.Types.ObjectId], default: [] }
});

export function notice(audience: "provider" | "renter", kind: keyof typeof messages) {
  return { _id: new Types.ObjectId(), audience, kind, createdAt: new Date(), readBy: [] };
}

// Store the latest 50 events on the booking in the same write as the change.
export function appendEvents(...events: ReturnType<typeof notice>[]) {
  return { $push: { events: { $each: events, $slice: -50 } } };
}
