import { notice, appendEvents } from "./booking.events.js";
import { randomUUID } from "node:crypto";
import type { Types } from "mongoose";
import Booking from "./booking.model.js";
import { BookingError, today } from "./booking.service.js";

// No card data, payment gateway or external money movement. Only demo records.
export async function simulatePayment(id: Types.ObjectId, renter: Types.ObjectId, user: string) {
  if (process.env.ENABLE_DEMO_PAYMENTS !== "true" || process.env.NODE_ENV === "production")
    throw new BookingError(403, "Demo payments disabled");

  const scope = { _id: id, renter };
  const booking = await Booking.findOne(scope).lean();
  if (!booking) throw new BookingError(404, "Booking not found");
  if (booking.status !== "confirmed" || booking.endDate <= today())
    throw new BookingError(409, "Requires a confirmed booking before its return date");
  const total = booking.cost?.total;
  if (!total || total <= 0 || !Number.isSafeInteger(Math.round(total * 100)))
    throw new BookingError(409, "Invalid booking total");

  // One payment per booking. A retry returns the original receipt.
  const updated = await Booking.findOneAndUpdate({
    ...scope, status: "confirmed", endDate: { $gt: today() }, "cost.total": total,
    demoPayment: { $exists: false }
  }, { ...appendEvents(notice("provider", "paid")), $set: {
    updatedBy: user,
    demoPayment: { reference: "DEMO-" + randomUUID(), currency: "INR", paidBy: user,
      paidAt: new Date(), amount: total, status: "paid", refundedAmount: 0 }
  } }, { returnDocument: "after", runValidators: true }).lean();
  if (updated) return { created: true, payment: updated.demoPayment };
  const existing = await Booking.findOne({ ...scope, status: "confirmed",
    endDate: { $gt: today() }, "demoPayment.status": "paid" }).lean();
  if (!existing) throw new BookingError(409, "Booking changed. Refresh and retry");
  return { created: false, payment: existing.demoPayment };
}
