import { notice, appendEvents } from "./booking.events.js";
import { z } from "zod";
import { Types } from "mongoose";
import Resource from "../resource/resource.model.js";
import Organization from "../organization/organization.model.js";
import Booking from "./booking.model.js";

export class BookingError extends Error {
  constructor(public code: number, message: string) { super(message); }
}
export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid ID")
  .transform(value => new Types.ObjectId(value));
export const requestSchema = z.strictObject({
  resourceId: objectId,
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  operator: z.boolean().default(false),
  delivery: z.boolean().default(false)
});
type Input = z.infer<typeof requestSchema>;
const day = 86400000;
const date = (time: number) => new Date(time).toISOString().slice(0, 10);
export const today = () => date(Date.now() + 330 * 60000); // IST

function paise(value: number) {
  const n = Math.round(value * 100);
  if (value < 0 || !Number.isSafeInteger(n) || Math.abs(value * 100 - n) > 0.00001)
    throw new BookingError(422, "Check resource prices and decimal places");
  return n;
}

async function calculate(input: Input, renter: Types.ObjectId) {
  const { resourceId, startDate, endDate, operator, delivery } = input;
  const days = (Date.parse(endDate) - Date.parse(startDate)) / day;
  if (startDate < today() || days < 1 || days > 365)
    throw new BookingError(400, "Choose 1–365 days starting today or later in India");
  const machine = await Resource.findOne({
    _id: resourceId, status: "published", isUnderMaintenance: false
  }).lean();
  if (!machine || !await Organization.exists({ _id: machine.organization, isActive: true }))
    throw new BookingError(404, "Resource unavailable");
  if (machine.organization.equals(renter))
    throw new BookingError(400, "Choose a different organization's machine");
  if (days < machine.minimumRentalDays || days > machine.maximumRentalDays)
    throw new BookingError(400, "Rental duration outside the machine's limits");
  if ((operator && !machine.operatorAvailable) || (delivery && !machine.deliveryAvailable))
    throw new BookingError(400, "Selected service unavailable");
  const dailyRate = machine.pricing?.daily;
  if (!dailyRate) throw new BookingError(422, "Missing daily rate");
  const rent = paise(dailyRate) * days;
  const operatorFee = operator ? paise(machine.operatorCharges) * days : 0;
  const deliveryFee = delivery ? paise(machine.deliveryCharges) : 0;
  const deposit = paise(machine.pricing?.securityDeposit ?? 0);
  const subtotal = rent + operatorFee + deliveryFee;
  if (!Number.isSafeInteger(subtotal + deposit))
    throw new BookingError(422, "Total exceeds supported range");
  const cost = { days, dailyRate, rent: rent / 100, operatorFee: operatorFee / 100,
    deliveryFee: deliveryFee / 100, subtotal: subtotal / 100,
    deposit: deposit / 100, total: (subtotal + deposit) / 100 };
  const reservedDays = Array.from({ length: days }, (_, i) => date(Date.parse(startDate) + i * day));
  return { provider: machine.organization, cost, reservedDays };
}

const conflict = () => new BookingError(409, "Machine already reserved for overlapping dates");
export async function quote(input: Input, renter: Types.ObjectId) {
  const { provider, cost, reservedDays } = await calculate(input, renter);
  const taken = await Booking.exists({
    resource: input.resourceId, status: "confirmed", reservedDays: { $in: reservedDays }
  });
  return { provider, cost, available: !taken };
}

export async function requestBooking(input: Input, renter: Types.ObjectId, user: string) {
  const { provider, cost, available } = await quote(input, renter);
  if (!available) throw conflict();
  const { resourceId, ...options } = input;
  return Booking.create({ ...options, resource: resourceId, renter, provider, cost,
    requestedBy: user, updatedBy: user, events: [notice("provider", "requested")] });
}

let indexes: Promise<void> | undefined;
export async function changeStatus(action: "approve" | "reject" | "cancel" | "complete",
  id: Types.ObjectId, org: Types.ObjectId, user: string) {
  const scope = { _id: id, ...(action === "cancel" ? { renter: org } : { provider: org }) };
  const b = await Booking.findOne(scope).lean();
  if (!b) throw new BookingError(404, "Booking not found");
  const invalid = new BookingError(409, "Action unavailable for this status or date");
  const status = { approve: "confirmed", reject: "rejected", cancel: "cancelled",
    complete: "completed" }[action];
  let reservedDays: string[] = [];
  if (action === "complete") {
    if (b.status !== "confirmed" || b.endDate > today()) throw invalid;
  } else if (action === "cancel") {
    if (b.status !== "pending" && !(b.status === "confirmed" && b.startDate > today())) throw invalid;
  } else {
    if (b.status !== "pending") throw invalid;
    if (action === "approve") {
      if (!await Organization.exists({ _id: b.renter, isActive: true }))
        throw new BookingError(409, "Renter unavailable");
      const fresh = await calculate({ resourceId: b.resource, startDate: b.startDate,
        endDate: b.endDate, operator: b.operator, delivery: b.delivery }, b.renter);
      if (!fresh.provider.equals(org) ||
          Object.entries(fresh.cost).some(([k, v]) => b.cost?.[k as keyof typeof fresh.cost] !== v))
        throw new BookingError(409, "Listing changed. Request a new quote");
      reservedDays = fresh.reservedDays;
      // Fail closed even when Mongoose autoIndex is disabled.
      indexes ??= Booking.createIndexes().then(() => {}).catch(error => {
        indexes = undefined;
        throw error;
      });
      await indexes;
    }
  }
  // Compare the receipt as well as status so a racing payment cannot escape a refund.
  const payment = b.demoPayment;
  const guard = payment ? { "demoPayment.reference": payment.reference } : { demoPayment: { $exists: false } };
  const refund = action === "cancel" ? payment?.amount :
    action === "complete" ? b.cost?.deposit : 0;
  const settlement = payment?.status === "paid" && refund && refund > 0 ? {
    "demoPayment.status": action === "cancel" ? "refunded" : "deposit_returned",
    "demoPayment.refundedAmount": refund, "demoPayment.refundedAt": new Date()
  } : {};
  const events = [action === "cancel" ? notice("provider", "cancelled") :
    notice("renter", action === "approve" ? "approved" : action === "reject" ? "rejected" : "completed")];
  if (payment?.status === "paid" && refund && refund > 0)
    events.push(notice("renter", action === "cancel" ? "refunded" : "deposit_returned"));
  try {
    const updated = await Booking.findOneAndUpdate({ ...scope, status: b.status, ...guard },
      { ...appendEvents(...events), $set: { status, updatedBy: user, reservedDays, ...settlement } }, { returnDocument: "after", runValidators: true });
    if (!updated) throw invalid;
    return updated;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000) throw conflict();
    throw error;
  }
}
