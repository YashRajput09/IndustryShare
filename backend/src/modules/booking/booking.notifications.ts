import { Router, type Response } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { authorizeOrganization } from "../../middlewares/organization.middleware.js";
import Booking from "./booking.model.js";
import { BookingError, objectId } from "./booking.service.js";
import { messages } from "./booking.events.js";

export const notificationRoutes = Router();
const path = "/organization/:organizationId/notifications";
const access = authorizeOrganization("owner", "resource_manager", "procurement_manager");
const query = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  unread: z.enum(["true", "false"]).optional()
});

function scopes(res: Response) {
  const org = objectId.parse(res.locals.organizationId);
  const role = res.locals.organizationRole;
  const sides: ("provider" | "renter")[] = [];
  if (role !== "procurement_manager") sides.push("provider");
  if (role !== "resource_manager") sides.push("renter");
  return sides.map(side => ({ side, filter: { [side]: org } }));
}

notificationRoutes.get(path, access, async (req, res) => {
  const { page, limit, unread } = query.parse(req.query);
  const user = objectId.parse(res.locals.userId);
  const allowed = scopes(res);
  const [result] = await Booking.aggregate([
    { $match: { $or: allowed.map(a => a.filter), "events.0": { $exists: true } } },
    { $unwind: "$events" },
    { $match: { $or: allowed.map(a => ({ ...a.filter, "events.audience": a.side })) } },
    { $project: { _id: "$events._id", bookingId: "$_id", resourceId: "$resource",
      kind: "$events.kind", audience: "$events.audience", createdAt: "$events.createdAt",
      read: { $in: [user, "$events.readBy"] } } },
    { $facet: {
      unread: [{ $match: { read: false } }, { $count: "n" }],
      total: [{ $match: unread === "true" ? { read: false } : {} }, { $count: "n" }],
      items: [{ $match: unread === "true" ? { read: false } : {} },
        { $sort: { createdAt: -1, _id: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }]
    } }
  ]);
  const total = result.total[0]?.n ?? 0;
  const notifications = result.items.map((item: { kind: keyof typeof messages }) =>
    ({ ...item, message: messages[item.kind] }));
  res.set("Cache-Control", "private, no-store").json({ success: true, notifications,
    unreadCount: result.unread[0]?.n ?? 0, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
});

async function mark(res: Response, id?: Types.ObjectId) {
  const user = objectId.parse(res.locals.userId);
  const before = new Date();
  for (const { side, filter } of scopes(res)) {
    const match = id ? { _id: id } : { createdAt: { $lte: before } };
    const result = await Booking.updateMany(
      { ...filter, events: { $elemMatch: { audience: side, ...match } } },
      { $addToSet: { "events.$[event].readBy": user } },
      { timestamps: false, arrayFilters: [{ "event.audience": side,
        ...(id ? { "event._id": id } : { "event.createdAt": { $lte: before } }) }] });
    if (id && result.matchedCount) return;
  }
  if (id) throw new BookingError(404, "Notification not found");
}
notificationRoutes.patch(path + "/read-all", access, async (_req, res) => {
  await mark(res);
  res.json({ success: true });
});
notificationRoutes.patch(path + "/:notificationId/read", access, async (req, res) => {
  await mark(res, objectId.parse(req.params.notificationId));
  res.json({ success: true });
});
