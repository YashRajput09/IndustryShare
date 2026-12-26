import { z } from "zod";
import type { Types } from "mongoose";
import Booking from "../booking/booking.model.js";
import { today } from "../booking/booking.service.js";
import Resource from "../resource/resource.model.js";

const options = z.strictObject({
  month: z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/, "Expected YYYY-MM").optional(),
  months: z.coerce.number().int().min(1).max(12).default(6)
});
const ist = (date: Date) => new Date(date.getTime() + 330 * 60000).toISOString().slice(0, 10);
const counts = () => ({ total: 0, pending: 0, confirmed: 0, completed: 0, cancelled: 0, rejected: 0 });
const percent = (a: number, b: number) => b ? Math.round(10000 * a / b) / 100 : 0;
const day = 86400000;

export async function dashboard(org: Types.ObjectId, user: Types.ObjectId, raw: unknown) {
  const query = options.parse(raw);
  const month = query.month ?? today().slice(0, 7);
  const year = Number(month.slice(0, 4)), m = Number(month.slice(5)) - 1;
  const start = Date.UTC(year, m, 1), end = Date.UTC(year, m + 1, 1);
  const series = Array.from({ length: query.months }, (_, i) => ({
    month: new Date(Date.UTC(year, m + i + 1 - query.months, 1)).toISOString().slice(0, 7),
    incomingPaise: 0, outgoingPaise: 0
  }));
  const rentalStarts = series.map(({ month }) => ({ month, incoming: 0, outgoing: 0 }));
  const resources = await Resource.find({ organization: org })
    .select("name status isUnderMaintenance averageRating totalReviews createdAt").lean();
  const inventory = { total: resources.length, published: 0, draft: 0, paused: 0, archived: 0, maintenance: 0 };
  const machines = new Map(resources.map(r => {
    inventory[r.status]++;
    if (r.isUnderMaintenance && r.status !== "archived") inventory.maintenance++;
    const since = r.createdAt ? Math.max(start, Date.parse(ist(r.createdAt))) : start;
    return [String(r._id), { resourceId: String(r._id), name: r.name, status: r.status,
      averageRating: r.averageRating, totalReviews: r.totalReviews, bookings: 0, bookedDays: 0,
      capacityDays: r.status === "published" ? Math.max(0, (end - since) / day) : 0 }];
  }));
  const incoming = counts(), outgoing = counts();
  let unreadCount = 0;
  const recent: object[] = [];
  // Stream only the required fields. Booking counts and recent activity are all-time.
  const cursor = Booking.find({ $or: [{ provider: org }, { renter: org }] })
    .select("resource provider renter startDate endDate status cost.subtotal demoPayment.status demoPayment.paidAt demoPayment.refundedAt updatedAt +events")
    .sort({ updatedAt: -1, _id: -1 }).lean().cursor();
  for await (const b of cursor) {
    const provider = b.provider.equals(org);
    const stats = provider ? incoming : outgoing;
    stats.total++;
    stats[b.status]++;
    const side = provider ? "provider" : "renter";
    unreadCount += (b.events ?? []).filter(e => e.audience === side &&
      !e.readBy.some(id => id.equals(user))).length;
    if (recent.length < 5) recent.push({ bookingId: b._id, resourceId: b.resource, side,
      status: b.status, startDate: b.startDate, endDate: b.endDate, updatedAt: b.updatedAt });

    // Cash flow follows payment/refund timestamps. Deposits never count as income.
    const payment = b.demoPayment;
    if (payment?.paidAt && b.cost?.subtotal != null) {
      const amount = Math.round(b.cost.subtotal * 100);
      const field = provider ? "incomingPaise" : "outgoingPaise";
      const paid = series.find(s => s.month === ist(payment.paidAt).slice(0, 7));
      if (paid) paid[field] += amount;
      if (payment.status === "refunded" && payment.refundedAt) {
        const key = ist(payment.refundedAt).slice(0, 7);
        const refunded = series.find(s => s.month === key);
        if (refunded) refunded[field] -= amount;
      }
    }
    if (b.status !== "confirmed" && b.status !== "completed") continue;
    // Count each rental once, even if it occupies capacity in several months.
    const period = rentalStarts.find(row => row.month === b.startDate.slice(0, 7));
    if (period) period[provider ? "incoming" : "outgoing"]++;
    if (!provider) continue;
    const machine = machines.get(String(b.resource));
    if (!machine?.capacityDays) continue;
    const from = Math.max(end - machine.capacityDays * day, Date.parse(b.startDate));
    const until = Math.min(end, Date.parse(b.endDate));
    if (until > from) {
      machine.bookings++;
      machine.bookedDays += (until - from) / day;
    }
  }
  const monthly = series.map(s => ({ month: s.month, earnings: s.incomingPaise / 100,
    expenses: s.outgoingPaise / 100, net: (s.incomingPaise - s.outgoingPaise) / 100 }));
  const published = [...machines.values()].filter(r => r.status === "published");
  const usage = published.filter(r => r.capacityDays > 0).map(r => ({
    ...r, utilizationPercent: percent(r.bookedDays, r.capacityDays)
  })).sort((a,b) => b.bookings - a.bookings || b.bookedDays - a.bookedDays || a.name.localeCompare(b.name));
  const bookedDays = usage.reduce((n,r) => n + r.bookedDays, 0);
  const capacityDays = usage.reduce((n,r) => n + r.capacityDays, 0);
  return { month, timezone: "Asia/Kolkata", inventory, incoming, outgoing, rentalStarts, unreadCount, recent,
    demoCashFlow: { currency: "INR", selected: monthly[monthly.length - 1], monthly },
    scheduledUtilization: { bookedDays, capacityDays, percent: percent(bookedDays, capacityDays), machines: usage },
    mostBooked: usage.filter(r => r.bookings).slice(0,5),
    topRated: published.filter(r => r.totalReviews > 0)
      .sort((a,b) => b.averageRating - a.averageRating || b.totalReviews - a.totalReviews)
      .slice(0,5).map(({resourceId,name,averageRating,totalReviews}) =>
        ({resourceId,name,averageRating,totalReviews})) };
}
