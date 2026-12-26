import { Schema, model } from "mongoose";

const amount = { type: Number, required: true, min: 0 };
const id = (ref: string) => ({ type: Schema.Types.ObjectId, ref, required: true as const });
const demoPayment = new Schema({
  reference: { type: String, required: true },
  currency: { type: String, enum: ["INR"], required: true },
  status: { type: String, enum: ["paid", "refunded", "deposit_returned"], required: true },
  amount, paidAt: { type: Date, required: true }, paidBy: id("User"),
  refundedAmount: amount, refundedAt: Date
}, { _id: false });

const schema = new Schema({
  demoPayment: { type: demoPayment, default: undefined },
  resource: id("Resource"),
  provider: id("Organization"),
  renter: id("Organization"),
  requestedBy: id("User"),
  updatedBy: id("User"),
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  operator: { type: Boolean, required: true },
  delivery: { type: Boolean, required: true },
  cost: {
    days: amount, dailyRate: amount, rent: amount, operatorFee: amount,
    deliveryFee: amount, subtotal: amount, deposit: amount, total: amount
  },
  status: {
    type: String, required: true, default: "pending",
    enum: ["pending", "confirmed", "cancelled", "rejected", "completed"]
  },
  reservedDays: { type: [String], select: false, default: undefined }
}, { timestamps: true });

// MongoDB indexes each day separately. Changing status and reserving all
// days is a single write. A cancellation releases all keys in that write.
schema.index({ resource: 1, reservedDays: 1 }, {
  unique: true, name: "one_machine_per_day",
  partialFilterExpression: { status: "confirmed" }
});
schema.index({ provider: 1, createdAt: -1, _id: -1 });
schema.index({ renter: 1, createdAt: -1, _id: -1 });
export default model("Booking", schema);
