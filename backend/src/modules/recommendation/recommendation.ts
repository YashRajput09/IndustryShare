import { z } from "zod";
import type { Types } from "mongoose";
import Booking from "../booking/booking.model.js";
import { BookingError, objectId, today } from "../booking/booking.service.js";
import Organization from "../organization/organization.model.js";
import Resource from "../resource/resource.model.js";
import { cosine, score, vectorizer } from "./ranking.js";

const options = z.strictObject({
  q: z.string().trim().min(1).max(160).optional(),
  similarTo: objectId.optional(),
  maxDaily: z.coerce.number().positive().max(1e9).optional(),
  city: z.string().trim().min(1).max(100).optional(),
  startDate: z.iso.date().optional(), endDate: z.iso.date().optional(),
  limit: z.coerce.number().int().min(1).max(20).default(5)
}).refine(o => !(o.q && o.similarTo), "Use either q or similarTo");

export async function recommend(org: Types.ObjectId, query: unknown) {
  const { q, similarTo, maxDaily, city, startDate, endDate, limit } = options.parse(query);
  let days = 0;
  if (startDate || endDate) {
    if (!startDate || !endDate || startDate < today() || endDate <= startDate)
      throw new BookingError(400, "Provide both dates, starting today or later with a later return date");
    days = (Date.parse(endDate) - Date.parse(startDate)) / 86400000;
    if (days > 365) throw new BookingError(400, "Choose at most 365 days");
  }
  const [active, renter, history] = await Promise.all([
    Organization.find({ isActive: true, _id: { $ne: org } }).select("_id").lean(),
    Organization.findById(org).select("address.city").lean(),
    Booking.find({ renter: org, status: "completed" }).sort({ endDate: -1, _id: -1 })
      .limit(10).select("resource").lean()
  ]);
  const preferredCity = city ?? renter?.address?.city;
  // For small catalogs. Keep the corpus stable across budget and date filters.
  const catalog = await Resource.find({ status: "published", isUnderMaintenance: false,
    organization: { $in: active.map(a => a._id) }, "pricing.daily": { $gt: 0 } })
    .select("name category manufacturer modelNumber description specifications pricing.daily address.city minimumRentalDays maximumRentalDays averageRating totalReviews")
    .lean();
  const rows = catalog.map(machine => {
    const text = [machine.name, machine.name, machine.category, machine.description,
      machine.manufacturer, machine.modelNumber, ...Object.values(machine.specifications ?? {})].join(" ");
    return { machine, text, id: String(machine._id) };
  });
  const byId = new Map(rows.map(row => [row.id, row]));
  const seed = similarTo ? byId.get(String(similarTo)) : undefined;
  if (similarTo && !seed) throw new BookingError(404, "Reference machine unavailable");
  const vector = vectorizer(rows.map(row => row.text));
  const intent = vector(q ?? seed?.text ?? "");
  const profile = vector(history.map(h => byId.get(String(h.resource))?.text ?? "").join(" "));
  const candidates = rows.filter(({ machine: m, id }) => id !== seed?.id &&
    (!maxDaily || m.pricing!.daily <= maxDaily) &&
    (!days || (days >= m.minimumRentalDays && days <= m.maximumRentalDays)));
  const reserved = startDate && endDate && candidates.length ? await Booking.find({
    resource: { $in: candidates.map(c => c.machine._id) }, status: "confirmed",
    startDate: { $lt: endDate }, endDate: { $gt: startDate }
  }).select("resource").lean() : [];
  const blocked = new Set(reserved.map(b => String(b.resource)));
  const results = [];
  for (const { machine: m, id, text } of candidates) {
    if (blocked.has(id)) continue;
    const doc = vector(text);
    const content = q || seed ? cosine(intent, doc) : undefined;
    if (content === 0) continue;
    const past = profile.size ? cosine(profile, doc) : undefined;
    const local = preferredCity ? Number(m.address?.city?.toLowerCase() === preferredCity.toLowerCase()) : undefined;
    const daily = m.pricing!.daily;
    const rating = m.averageRating ?? 0;
    const signals = { content, history: past, city: local, budget: maxDaily ? 1 - daily / maxDaily : undefined,
      rating: rating / 5 };
    const reasons = [];
    if (content) reasons.push(seed ? "Similar listing details" : "Matches search terms");
    if (past) reasons.push("Shares terms with previous rentals");
    if (local) reasons.push("Preferred city");
    if (maxDaily) reasons.push("Within daily budget");
    if (days) reasons.push("Available for selected dates");
    if (m.totalReviews) reasons.push(rating + "/5 from " + m.totalReviews + " reviews");
    results.push({ resourceId: id, name: m.name, category: m.category, city: m.address?.city,
      dailyRate: daily, averageRating: rating, score: score(signals), signals, reasons });
  }
  results.sort((a,b) => b.score - a.score || a.dailyRate - b.dailyRate || a.resourceId.localeCompare(b.resourceId));
  return { mode: seed ? "similar" : q ? "search" : profile.size ? "personalized" : "discovery",
    historyUsed: profile.size > 0, availabilityChecked: Boolean(days),
    preferredCity, totalMatches: results.length, recommendations: results.slice(0, limit) };
}
