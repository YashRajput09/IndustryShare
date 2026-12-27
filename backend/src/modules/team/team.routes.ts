import { Router, type ErrorRequestHandler } from "express";
import { z } from "zod";
import { isAuthenticated } from "../../middlewares/auth.middleware.js";
import { authorizeOrganization } from "../../middlewares/organization.middleware.js";
import Membership from "../membership/membership.model.js";
import User from "../user/user.model.js";

const router = Router();
const path = "/:organizationId/members";
const staff = ["resource_manager", "procurement_manager"] as const;
const change = z.strictObject({ role: z.enum(staff) });
const add = change.extend({
  email: z.string().trim().toLowerCase().email().max(254),
});
const memberId = z.string().regex(/^[a-f0-9]{24}$/i);
const owner = authorizeOrganization("owner");
router.use(isAuthenticated);
router.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});

router.get(path, owner, async (_req, res) => {
  const rows = await Membership.find({
    organization: res.locals.organizationId,
    isActive: true,
  })
    .select("role user")
    .sort({ createdAt: 1, _id: 1 })
    .populate<{
      user: { fullName: string; email: string; isActive: boolean } | null;
    }>("user", "fullName email isActive")
    .lean();
  const members = rows.map((row) => ({
    _id: row._id,
    role: row.role,
    fullName: row.user?.fullName ?? "Unavailable account",
    email: row.user?.email ?? "",
    accountActive: !!row.user?.isActive,
  }));
  res.json({ success: true, members });
});

router.post(path, owner, async (req, res) => {
  const { email, role } = add.parse(req.body);
  const account = await User.findOne({ email, isActive: true })
    .select("_id")
    .lean();
  if (!account) {
    res
      .status(404)
      .json({
        success: false,
        message: "No active account found. Ask the employee to register first.",
      });
    return;
  }
  if (String(account._id) === String(res.locals.userId)) {
    res
      .status(409)
      .json({ success: false, message: "You already own this organization." });
    return;
  }
  const key = { organization: res.locals.organizationId, user: account._id };
  // Only a disabled, non-owner membership can be restored. The existing
  // unique index on user + organization resolves concurrent creation attempts.
  const restored = await Membership.findOneAndUpdate(
    { ...key, isActive: false, role: { $in: [...staff] } },
    { $set: { role, isActive: true } },
    { returnDocument: "after", runValidators: true },
  );
  if (restored) {
    res.json({
      success: true,
      message: "Member access restored.",
      memberId: restored._id,
    });
    return;
  }
  if (await Membership.exists(key)) {
    res
      .status(409)
      .json({
        success: false,
        message: "This account already has a membership.",
      });
    return;
  }
  const created = await Membership.create({ ...key, role, isActive: true });
  res
    .status(201)
    .json({ success: true, message: "Member added.", memberId: created._id });
});

for (const action of ["patch", "delete"] as const) {
  router[action](path + "/:memberId", owner, async (req, res) => {
    const _id = memberId.parse(req.params.memberId);
    const patch =
      action === "patch" ? change.parse(req.body) : { isActive: false };
    // Include authorization constraints in the write, even for a stale browser tab.
    const result = await Membership.updateOne(
      {
        _id,
        organization: res.locals.organizationId,
        user: { $ne: res.locals.userId },
        isActive: true,
        role: { $in: [...staff] },
      },
      { $set: patch },
      { runValidators: true },
    );
    if (!result.matchedCount) {
      res
        .status(404)
        .json({
          success: false,
          message: "Editable team member not found. Refresh the list.",
        });
      return;
    }
    res.json({
      success: true,
      message: action === "patch" ? "Role updated." : "Member access removed.",
    });
  });
}

const errors: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof z.ZodError) {
    res
      .status(400)
      .json({
        success: false,
        message: "Check the email, member ID and manager role.",
      });
    return;
  }
  if (error?.code === 11000) {
    res
      .status(409)
      .json({
        success: false,
        message: "This account already has a membership.",
      });
    return;
  }
  res
    .status(500)
    .json({
      success: false,
      message: "Could not manage this team. Please retry.",
    });
};
router.use(errors);
export default router;
