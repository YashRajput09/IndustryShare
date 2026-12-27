import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { isAuthenticated } from "../../middlewares/auth.middleware.js";
import { authorizeOrganization } from "../../middlewares/organization.middleware.js";
import Membership from "../membership/membership.model.js";
import User from "../user/user.model.js";
import Organization from "../organization/organization.model.js";
import Resource from "../resource/resource.model.js";
import Booking from "../booking/booking.model.js";

const router = Router();
const id = z.string().regex(/^[a-f0-9]{24}$/i);
const paging = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  q: z.string().trim().max(80).default(""),
  filter: z.string().max(20).default(""),
});
const decision = z
  .strictObject({
    status: z.enum(["verified", "rejected"]),
    note: z.string().trim().max(400).default(""),
    updatedAt: z.iso.datetime(),
  })
  .refine((d) => d.status !== "rejected" || d.note.length >= 3);
const limit = 10;
router.use(isAuthenticated);
router.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
router.get("/access", async (_req, res) => {
  const allowed = !!(await User.exists({
    _id: res.locals.userId,
    role: "super_admin",
    isActive: true,
  }));
  res.json({ success: true, allowed });
});
router.post(
  "/organizations/:organizationId/request",
  authorizeOrganization("owner"),
  async (_req, res) => {
    const result = await Organization.updateOne(
      {
        _id: res.locals.organizationId,
        isActive: true,
        verificationStatus: { $in: ["unverified", "rejected"] },
      },
      {
        $set: { verificationStatus: "pending" },
        $unset: { verificationNote: 1 },
      },
    );
    if (!result.matchedCount) {
      res
        .status(409)
        .json({
          success: false,
          message:
            "Already pending or verified. Refresh organization settings.",
        });
      return;
    }
    res.json({ success: true });
  },
);
router.use(async (_req, res, next) => {
  if (
    !(await User.exists({
      _id: res.locals.userId,
      role: "super_admin",
      isActive: true,
    }))
  ) {
    res
      .status(403)
      .json({ success: false, message: "Super admin access required." });
    return;
  }
  next();
});
router.get("/stats", async (_req, res) => {
  const [
    users,
    suspended,
    organizations,
    pending,
    verified,
    resources,
    hidden,
    bookings,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ isActive: false }),
    Organization.countDocuments(),
    Organization.countDocuments({
      verificationStatus: "pending",
      isActive: true,
    }),
    Organization.countDocuments({ verificationStatus: "verified" }),
    Resource.countDocuments(),
    Resource.countDocuments({ adminHidden: true }),
    Booking.countDocuments(),
  ]);
  res.json({
    success: true,
    users,
    suspended,
    organizations,
    pending,
    verified,
    resources,
    hidden,
    bookings,
  });
});
router.get("/list/:section", async (req, res) => {
  const section = z
    .enum(["organizations", "users", "resources"])
    .parse(req.params.section);
  const { page, q, filter } = paging.parse(req.query);
  const escaped = Array.from(q, (c) =>
    ".*+?^$()[]{}|\\".includes(c) ? "\\" + c : c,
  ).join("");
  const term = new RegExp(escaped, "i");
  const skip = (page - 1) * limit;
  if (section === "organizations") {
    const state = z
      .enum(["", "pending", "unverified", "verified", "rejected"])
      .parse(filter);
    const where = {
      isActive: true,
      ...(state ? { verificationStatus: state } : {}),
      ...(q ? { $or: [{ name: term }, { businessEmail: term }] } : {}),
    };
    const [items, total] = await Promise.all([
      Organization.find(where)
        .select(
          "name businessEmail industryType phoneNumber website description address verificationStatus updatedAt +verificationNote",
        )
        .sort({ updatedAt: -1, _id: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Organization.countDocuments(where),
    ]);
    res.json({ success: true, items, total });
    return;
  }
  if (section === "users") {
    const state = z.enum(["", "active", "suspended"]).parse(filter);
    const where = {
      ...(state ? { isActive: state === "active" } : {}),
      ...(q ? { $or: [{ fullName: term }, { email: term }] } : {}),
    };
    const [items, total] = await Promise.all([
      User.find(where)
        .select("fullName email role isActive")
        .sort({ _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(where),
    ]);
    res.json({ success: true, items, total });
    return;
  }
  const state = z.enum(["", "published", "hidden"]).parse(filter);
  const where = {
    ...(state === "hidden"
      ? { adminHidden: true }
      : state === "published"
        ? { status: "published" as const }
        : {}),
    ...(q ? { name: term } : {}),
  };
  const [items, total] = await Promise.all([
    Resource.find(where)
      .select("name category organization description status +adminHidden")
      .populate("organization", "name")
      .sort({ updatedAt: -1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Resource.countDocuments(where),
  ]);
  res.json({ success: true, items, total });
});
router.patch("/organizations/:id", async (req, res) => {
  const org = id.parse(req.params.id),
    { status, note, updatedAt } = decision.parse(req.body);
  if (
    await Membership.exists({
      organization: org,
      user: res.locals.userId,
      isActive: true,
    })
  ) {
    res
      .status(403)
      .json({
        success: false,
        message:
          "A different administrator must review an organization you belong to.",
      });
    return;
  }
  const result = await Organization.updateOne(
    {
      _id: org,
      createdBy: { $ne: res.locals.userId },
      isActive: true,
      verificationStatus: "pending",
      updatedAt: new Date(updatedAt),
    },
    {
      $set: {
        verificationStatus: status,
        verificationNote: status === "rejected" ? note : "",
      },
    },
  );
  if (!result.matchedCount) {
    res
      .status(409)
      .json({
        success: false,
        message:
          "Request changed or unavailable. Refresh before reviewing again.",
      });
    return;
  }
  res.json({ success: true });
});
router.patch("/users/:id", async (req, res) => {
  const target = id.parse(req.params.id);
  const { active } = z.strictObject({ active: z.boolean() }).parse(req.body);
  const result = await User.updateOne(
    { _id: target, role: "user", isActive: !active },
    {
      $set: {
        isActive: active,
        ...(!active
          ? { tokensValidFrom: Math.floor(Date.now() / 1000) + 1 }
          : {}),
      },
    },
  );
  if (!result.matchedCount) {
    res
      .status(409)
      .json({
        success: false,
        message: "Account protected or already updated.",
      });
    return;
  }
  res.json({ success: true });
});
router.patch("/resources/:id", async (req, res) => {
  const target = id.parse(req.params.id);
  const { hide } = z.strictObject({ hide: z.boolean() }).parse(req.body);
  // Archived resources are excluded from the existing provider write routes.
  const result = hide
    ? await Resource.updateOne(
        { _id: target, status: "published" },
        { $set: { status: "archived", adminHidden: true } },
      )
    : await Resource.updateOne(
        { _id: target, status: "archived", adminHidden: true },
        { $set: { status: "paused" }, $unset: { adminHidden: 1 } },
      );
  if (!result.matchedCount) {
    res
      .status(409)
      .json({
        success: false,
        message: "Listing unavailable or already changed.",
      });
    return;
  }
  res.json({ success: true });
});
const errors: ErrorRequestHandler = (e, _req, res, _next) => {
  if (e instanceof z.ZodError) {
    res
      .status(400)
      .json({
        success: false,
        message:
          "Check the request fields. Rejection reasons must be 3–400 characters.",
      });
    return;
  }
  res
    .status(500)
    .json({
      success: false,
      message: "Admin request failed. Please try again.",
    });
};
router.use(errors);
export default router;
