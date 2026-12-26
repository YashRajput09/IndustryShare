import { notice, appendEvents } from "./booking.events.js";
import { Router } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { authorizeOrganization } from "../../middlewares/organization.middleware.js";
import Resource from "../resource/resource.model.js";
import Organization from "../organization/organization.model.js";
import Booking from "./booking.model.js";
import { BookingError, objectId, today } from "./booking.service.js";

const input = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional()
});
const edit = input.partial().refine(value => Object.keys(value).length > 0, "Provide rating or comment");
const paging = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10)
});

// A single review fits inside each booking. A transaction also updates the
// resource fields used by the marketplace's existing sort and filter queries.
async function mutate(action: "post" | "patch" | "delete", bookingId: Types.ObjectId,
  renter: Types.ObjectId, author: Types.ObjectId, body: unknown) {
  const changes = action === "post" ? input.parse(body) :
    action === "patch" ? edit.parse(body) : {};
  return Booking.db.transaction(async session => {
    const booking = await Booking.findOne({ _id: bookingId, renter }).session(session).lean();
    if (!booking) throw new BookingError(404, "Booking not found");
    if (booking.status !== "completed" || booking.endDate > today())
      throw new BookingError(409, "Only completed rentals can be reviewed");
    if (!booking.requestedBy.equals(author) || booking.provider.equals(renter))
      throw new BookingError(403, "Only the original renter can review");
    const previous = booking.review;
    if (action === "post" && previous) throw new BookingError(409, "Booking already reviewed");
    if (action !== "post" && !previous) throw new BookingError(404, "Review not found");
    if (previous && !previous.author.equals(author))
      throw new BookingError(403, "Only the author can change this review");

    const now = new Date();
    const review = action === "delete" ? null : {
      comment: "", ...previous, ...changes, author, createdAt: previous?.createdAt ?? now, updatedAt: now
    };
    const result = await Booking.updateOne({ _id: bookingId, renter, status: "completed",
      review: { $exists: action !== "post" } },
      { ...appendEvents(notice("provider", action === "post" ? "reviewed" :
        action === "patch" ? "review_edited" : "review_deleted")),
        ...(review ? { $set: { review } } : { $unset: { review: 1 } }) },
      { session, runValidators: true });
    if (!result.matchedCount) throw new BookingError(409, "Review changed. Refresh and retry");

    const [summary] = await Booking.aggregate<{ count: number; mean: number }>([
      { $match: { resource: booking.resource, status: "completed", "review.rating": { $exists: true } } },
      { $group: { _id: null, count: { $sum: 1 }, mean: { $avg: "$review.rating" } } }
    ]).session(session);
    const totalReviews = summary?.count ?? 0;
    const averageRating = Number((summary?.mean ?? 0).toFixed(2));
    const saved = await Resource.updateOne({ _id: booking.resource },
      { $set: { totalReviews, averageRating } }, { session, runValidators: true });
    if (!saved.matchedCount) throw new BookingError(404, "Resource not found");
    return { review, averageRating, totalReviews };
  });
}

// Mounted after authentication on the booking router.
export const reviewRoutes = Router();
const path = "/organization/:organizationId/:bookingId/review";
const canReview = authorizeOrganization("owner", "procurement_manager");
for (const action of ["post", "patch", "delete"] as const) {
  reviewRoutes[action](path, canReview, async (req, res) => {
    const result = await mutate(action, objectId.parse(req.params.bookingId),
      objectId.parse(res.locals.organizationId), objectId.parse(res.locals.userId), req.body);
    res.status(action === "post" ? 201 : 200).json({ success: true, ...result });
  });
}

reviewRoutes.get("/resources/:resourceId/reviews", async (req, res) => {
  const resource = objectId.parse(req.params.resourceId);
  const { page, limit } = paging.parse(req.query);
  const machine = await Resource.findOne({ _id: resource, status: "published" })
    .select("organization").lean();
  if (!machine || !await Organization.exists({ _id: machine.organization, isActive: true }))
    throw new BookingError(404, "Resource unavailable");
  const [data] = await Booking.aggregate([
    { $match: { resource, status: "completed", "review.rating": { $exists: true } } },
    { $sort: { "review.createdAt": -1, _id: -1 } },
    { $project: { _id: 0, rating: "$review.rating", comment: "$review.comment",
      createdAt: "$review.createdAt", updatedAt: "$review.updatedAt", verifiedRental: { $literal: true } } },
    { $facet: {
      reviews: [{ $skip: (page - 1) * limit }, { $limit: limit }],
      stats: [{ $group: { _id: null, total: { $sum: 1 }, mean: { $avg: "$rating" } } }]
    } }
  ]);
  const totalReviews = data.stats[0]?.total ?? 0;
  res.json({ success: true, reviews: data.reviews, totalReviews,
    averageRating: Number((data.stats[0]?.mean ?? 0).toFixed(2)),
    pagination: { page, limit, totalPages: Math.ceil(totalReviews / limit) } });
});
