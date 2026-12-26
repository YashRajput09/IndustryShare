import { z } from "zod";
import type { Types } from "mongoose";
import Booking from "./booking.model.js";
import { today, BookingError } from "./booking.service.js";
import Resource from "../resource/resource.model.js";
import Organization from "../organization/organization.model.js";

// Phase describes the scheduled rental window. Only a provider can mark completion.
export function withPhase<T extends { status: string; startDate: string; endDate: string }>(
  booking: T, now = today()
) {
  let phase = booking.status;
  if (booking.status === "confirmed") {
    if (now < booking.startDate) phase = "upcoming";
    else if (now < booking.endDate) phase = "in_progress";
    else phase = "awaiting_completion";
  } else if (booking.status === "pending" && now > booking.startDate) {
    phase = "expired";
  }
  return { ...booking, phase };
}

const query = z.strictObject({
  month: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/, "Expected YYYY-MM").optional()
});

export async function calendar(resource: Types.ObjectId, params: unknown) {
  const now = today();
  const month = query.parse(params).month ?? now.slice(0, 7);
  const machine = await Resource.findOne({ _id: resource, status: "published" })
    .select("organization name isUnderMaintenance minimumRentalDays maximumRentalDays").lean();
  if (!machine || !await Organization.exists({ _id: machine.organization, isActive: true }))
    throw new BookingError(404, "Resource unavailable");

  const count = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const dates = Array.from({ length: count }, (_, i) => month + "-" + String(i + 1).padStart(2, "0"));
  // Use the same indexed reservation keys as quote(). Never expose booking or renter details.
  const rows = await Booking.find({ resource, status: "confirmed", reservedDays: { $in: dates } })
    .select("reservedDays -_id").lean();
  const reserved = new Set(rows.flatMap(row => row.reservedDays ?? []));
  const days = dates.map(date => {
    if (date < now) return { date, status: "past" };
    if (reserved.has(date)) return { date, status: "booked" };
    return { date, status: machine.isUnderMaintenance ? "maintenance" : "available" };
  });
  return { resourceId: resource, name: machine.name, month, today: now, timezone: "Asia/Kolkata",
    isUnderMaintenance: machine.isUnderMaintenance, minimumRentalDays: machine.minimumRentalDays,
    maximumRentalDays: machine.maximumRentalDays, days };
}
