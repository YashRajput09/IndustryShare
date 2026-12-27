import { Router, type ErrorRequestHandler } from "express";
import multer from "multer";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { isAuthenticated } from "../../middlewares/auth.middleware.js";
import { authorizeOrganization } from "../../middlewares/organization.middleware.js";
import { clearAuthCookie } from "../../utils/jwt.js";
import {
  uploadMultipleImages,
  deleteMultipleImages,
} from "../../utils/imageUpload.js";
import User from "../user/user.model.js";
import Organization from "../organization/organization.model.js";

const text = (max: number) => z.string().trim().min(2).max(max);
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{7,15}$/, "Enter 7–15 digits, optionally starting with +");
const profile = z.strictObject({
  fullName: text(100),
  phoneNumber: z.union([phone, z.literal("")]),
});
const company = z.strictObject({
  name: text(150),
  industryType: text(100),
  description: z.string().trim().max(1000),
  businessEmail: z.string().trim().email().max(254),
  phoneNumber: phone,
  website: z.union([z.url({ protocol: /^https?$/ }).max(300), z.literal("")]),
  address: z.strictObject({
    street: text(200),
    city: text(100),
    state: text(100),
    pincode: z.string().regex(/^[0-9]{6}$/, "Enter a six-digit PIN code"),
  }),
});
const passwords = z.strictObject({
  currentPassword: z.string().min(1).max(256),
  newPassword: z
    .string()
    .min(12)
    .refine((v) => !bcrypt.truncates(v), "Use at most 72 UTF-8 bytes"),
});
const userFields = "fullName email phoneNumber profileImage";
const orgFields =
  "name industryType description businessEmail phoneNumber website address logo verificationStatus +verificationNote";
const orgPath = "/organizations/:organizationId";
const owner = authorizeOrganization("owner");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fields: 0, fileSize: 2 * 1024 * 1024 },
}).single("image");
function imageType(b: Buffer) {
  if (b.subarray(0, 3).equals(Buffer.from([255, 216, 255])))
    return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return "image/png";
  if (
    b.toString("ascii", 0, 4) === "RIFF" &&
    b.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  return "";
}

export function settingsRouter(
  images = { upload: uploadMultipleImages, remove: deleteMultipleImages },
) {
  const router = Router();
  router.use(isAuthenticated);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  router.get("/profile", async (_req, res) => {
    const user = await User.findById(res.locals.userId)
      .select(userFields)
      .lean();
    if (!user) {
      res.status(404).json({ success: false, message: "Account unavailable" });
      return;
    }
    res.json({ success: true, user });
  });
  router.patch("/profile", async (req, res) => {
    const fields = profile.parse(req.body);
    const user = await User.findOneAndUpdate(
      { _id: res.locals.userId, isActive: true },
      { $set: fields },
      { returnDocument: "after", runValidators: true },
    )
      .select(userFields)
      .lean();
    if (!user) {
      res.status(404).json({ success: false, message: "Account unavailable" });
      return;
    }
    res.json({ success: true, user });
  });
  router.patch("/password", async (req, res) => {
    const input = passwords.parse(req.body);
    const user = await User.findOne({
      _id: res.locals.userId,
      isActive: true,
    }).select("+password");
    if (
      !user ||
      !(await bcrypt.compare(input.currentPassword, user.password))
    ) {
      res
        .status(400)
        .json({ success: false, message: "Current password is incorrect" });
      return;
    }
    if (await bcrypt.compare(input.newPassword, user.password)) {
      res
        .status(400)
        .json({ success: false, message: "Choose a different password" });
      return;
    }
    const password = await bcrypt.hash(input.newPassword, 12);
    const validFrom = Math.floor(Date.now() / 1000) + 1;
    const result = await User.updateOne(
      { _id: user._id, password: user.password, isActive: true },
      {
        $set: { password, tokensValidFrom: validFrom },
      },
    );
    if (!result.modifiedCount) {
      res
        .status(409)
        .json({ success: false, message: "Account changed. Sign in again." });
      return;
    }
    clearAuthCookie(res);
    // JWT issuance uses whole seconds. Allow an immediate sign-in after this response.
    await new Promise(resolve => setTimeout(resolve, Math.max(0, validFrom * 1000 - Date.now())));
    res.json({ success: true });
  });
  router.get(orgPath, owner, async (_req, res) => {
    const organization = await Organization.findById(res.locals.organizationId)
      .select(orgFields)
      .lean();
    if (!organization) {
      res
        .status(404)
        .json({ success: false, message: "Organization unavailable" });
      return;
    }
    res.json({ success: true, organization });
  });
  router.patch(orgPath, owner, async (req, res) => {
    const { address, ...fields } = company.parse(req.body);
    const current = await Organization.findById(res.locals.organizationId)
      .select("name verificationStatus")
      .lean();
    if (!current) {
      res
        .status(404)
        .json({ success: false, message: "Organization unavailable" });
      return;
    }
    if (
      current.name !== fields.name &&
      ["verified", "pending"].includes(current.verificationStatus)
    ) {
      res
        .status(409)
        .json({
          success: false,
          message: "Name changes require a verification review",
        });
      return;
    }
    const organization = await Organization.findOneAndUpdate(
      {
        _id: res.locals.organizationId,
        isActive: true,
        verificationStatus: current.verificationStatus,
        name: current.name,
      },
      {
        $set: {
          ...fields,
          "address.street": address.street,
          "address.city": address.city,
          "address.state": address.state,
          "address.pincode": address.pincode,
        },
      },
      { returnDocument: "after", runValidators: true },
    )
      .select(orgFields)
      .lean();
    if (!organization) {
      res
        .status(409)
        .json({
          success: false,
          message: "Organization changed. Reload and try again.",
        });
      return;
    }
    res.json({ success: true, organization });
  });
  for (const logo of [false, true]) {
    router.post(
      logo ? orgPath + "/logo" : "/profile/image",
      ...(logo ? [owner] : []),
      upload,
      async (req, res) => {
        const file = req.file;
        if (
          !file ||
          !file.mimetype ||
          file.mimetype !== imageType(file.buffer)
        ) {
          res
            .status(400)
            .json({
              success: false,
              message: "Select a JPG, PNG or WebP image up to 2 MB",
            });
          return;
        }
        const id = logo ? res.locals.organizationId : res.locals.userId;
        const uploaded = await images.upload(
          [file],
          (logo ? "logos/" : "profiles/") + id,
        );
        const url = uploaded[0]?.url;
        try {
          if (!url?.startsWith("https://"))
            throw new Error("Invalid upload response");
          const result = logo
            ? await Organization.updateOne(
                { _id: id, isActive: true },
                { $set: { logo: url } },
              )
            : await User.updateOne(
                { _id: id, isActive: true },
                { $set: { profileImage: url } },
              );
          if (!result.matchedCount) throw new Error("Unavailable");
        } catch (error) {
          await images.remove(uploaded).catch(() => undefined);
          throw error;
        }
        res.json({ success: true, url });
      },
    );
  }
  const errors: ErrorRequestHandler = (e, _req, res, _next) => {
    if (e instanceof z.ZodError) {
      const issue = e.issues[0];
      res
        .status(400)
        .json({
          success: false,
          message: [issue?.path.join("."), issue?.message]
            .filter(Boolean)
            .join(" · "),
        });
      return;
    }
    if (e instanceof multer.MulterError) {
      res
        .status(400)
        .json({ success: false, message: "Upload one image up to 2 MB" });
      return;
    }
    res
      .status(500)
      .json({
        success: false,
        message: "Settings could not be saved. Please retry.",
      });
  };
  router.use(errors);
  return router;
}
export default settingsRouter();
