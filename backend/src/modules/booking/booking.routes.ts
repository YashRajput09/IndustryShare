import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { isAuthenticated } from "../../middlewares/auth.middleware.js";
import { authorizeOrganization } from "../../middlewares/organization.middleware.js";
import Booking from "./booking.model.js";
import { BookingError, changeStatus, objectId, quote, requestBooking, requestSchema } from "./booking.service.js";

import { calendar, withPhase } from "./booking.calendar.js";

import { simulatePayment } from "./booking.payment.js";

import { reviewRoutes } from "./booking.review.js";

import { notificationRoutes } from "./booking.notifications.js";

import { recommend } from "../recommendation/recommendation.js";

import { dashboard } from "../analytics/dashboard.js";

const router = Router();
const base = "/organization/:organizationId";
const renter = authorizeOrganization("owner", "procurement_manager");
const provider = authorizeOrganization("owner", "resource_manager");
router.use(isAuthenticated);
router.use(reviewRoutes);
router.use(notificationRoutes);

router.get(base + "/dashboard", authorizeOrganization("owner"), async (req, res) => {
  const result = await dashboard(objectId.parse(res.locals.organizationId),
    objectId.parse(res.locals.userId), req.query);
  res.set("Cache-Control", "private, no-store").json({ success: true, ...result });
});

router.get(base + "/recommendations", renter, async (req, res) => {
  const result = await recommend(objectId.parse(res.locals.organizationId), req.query);
  res.set("Cache-Control", "private, no-store").json({ success: true, ...result });
});

router.get("/resources/:resourceId/calendar", async (req, res) => {
  const result = await calendar(objectId.parse(req.params.resourceId), req.query);
  res.set("Cache-Control", "private, no-store").json({ success: true, ...result });
});

router.post(base + "/:bookingId/demo-payment", renter, async (req, res) => {
  z.strictObject({}).parse(req.body === undefined ? {} : req.body);
  const result = await simulatePayment(objectId.parse(req.params.bookingId),
    objectId.parse(res.locals.organizationId), res.locals.userId);
  res.status(result.created ? 201 : 200).json({ success: true, demo: true, ...result });
});

router.post(base + "/quote", renter, async (req, res) => {
  const result = await quote(requestSchema.parse(req.body), objectId.parse(res.locals.organizationId));
  res.json({ success: true, ...result });
});

router.post(base, renter, async (req, res) => {
  const booking = await requestBooking(requestSchema.parse(req.body),
    objectId.parse(res.locals.organizationId), res.locals.userId);
  res.status(201).json({ success: true, booking: withPhase(booking.toObject({ useProjection: true })) });
});

const pagination = z.strictObject({
  payments: z.enum(["all", "paid", "refunded", "deposit_returned"]).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.enum(["pending", "confirmed", "cancelled", "rejected", "completed"]).optional()
});
for (const direction of ["incoming", "outgoing"] as const) {
  const incoming = direction === "incoming";
  const path = base + "/" + direction;
  const role = incoming ? provider : renter;
  const scope = (org: string) => incoming ? { provider: objectId.parse(org) } : { renter: objectId.parse(org) };
  router.get(path, role, async (req, res) => {
    const { page, limit, status, payments } = pagination.parse(req.query);
    const filter = {
      ...scope(res.locals.organizationId), ...(status && { status }),
      ...(payments && { "demoPayment.status": payments === "all"
        ? { $exists: true } : payments })
    };
    const [bookings, total] = await Promise.all([
      Booking.find(filter).sort(payments ? { "demoPayment.paidAt": -1, _id: -1 } : { createdAt: -1, _id: -1 }).skip((page - 1) * limit)
        .limit(limit).populate("resource", "name").lean(),
      Booking.countDocuments(filter)
    ]);
    res.json({ success: true, bookings: bookings.map(b => ({
      ...withPhase(b),
      canReview: !incoming && b.status === "completed" &&
        String(b.requestedBy) === String(res.locals.userId) &&
        (!b.review || String(b.review.author) === String(res.locals.userId))
    })), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  });
  router.get(path + "/:bookingId", role, async (req, res) => {
    const booking = await Booking.findOne({ ...scope(res.locals.organizationId),
      _id: objectId.parse(req.params.bookingId) }).lean();
    if (!booking) throw new BookingError(404, "Booking not found");
    res.json({ success: true, booking: withPhase(booking) });
  });
}

for (const action of ["approve", "reject", "cancel", "complete"] as const) {
  router.patch(base + "/:bookingId/" + action, action === "cancel" ? renter : provider,
    async (req, res) => {
      const booking = await changeStatus(action, objectId.parse(req.params.bookingId),
        objectId.parse(res.locals.organizationId), res.locals.userId);
      res.json({ success: true, booking: withPhase(booking.toObject({ useProjection: true })) });
    });
}

const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof z.ZodError) {
    res.status(400).json({ success: false, message: "Invalid booking data", issues: err.issues });
  } else if (err instanceof BookingError) {
    res.status(err.code).json({ success: false, message: err.message });
  } else {
    console.error("Booking operation failed", err);
    res.status(500).json({ success: false, message: "Booking operation failed" });
  }
};
router.use(errors);
export default router;
