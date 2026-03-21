const express = require("express");

const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { authorizePermission } = require("../../../middlewares/authorizePermission");
const { writeOperationLimiter } = require("../../../middlewares/rateLimit");
const leaveValidations = require("../validations/leaveValidations");
const leaveController = require("../controllers/leaveController");
let multer = null;
try {
  multer = require("multer");
} catch {
  // In dev, dependencies may be missing if node_modules volume wasn't populated.
  // Fallback to a no-op uploader so the API can still start.
  multer = null;
}
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { AppError } = require("../../../utils/errors");

const router = express.Router();
const authAndLoad = [authenticateAccessToken, enforcePasswordChange, loadRolePermissions];

const uploadsDir = path.join(__dirname, "../../../../uploads/leave");

const storage = multer
  ? multer.diskStorage({
      destination: (_req, _file, cb) => {
        fs.mkdirSync(uploadsDir, { recursive: true });
        cb(null, uploadsDir);
      },
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || "").toLowerCase();
        const random = crypto.randomBytes(16).toString("hex");
        cb(null, `${Date.now()}-${random}${ext}`);
      },
    })
  : null;

function attachmentFileFilter(_req, file, cb) {
  const allowed = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
  if (!allowed.has(file.mimetype)) {
    return cb(
      new AppError({
        message: "Invalid attachment type",
        statusCode: 400,
        error_code: "INVALID_ATTACHMENT_TYPE",
      }),
      false
    );
  }
  return cb(null, true);
}

const uploadAttachments = multer
  ? multer({
      storage,
      fileFilter: attachmentFileFilter,
      limits: { fileSize: 5 * 1024 * 1024 }, // 5MB each
    })
  : null;

function optionalAttachmentsUpload(req, res, next) {
  const contentType = String(req.headers?.["content-type"] || "").toLowerCase();
  const isMultipart = contentType.includes("multipart/form-data");

  // For multipart requests, multer is responsible for populating both:
  // - req.files (uploaded attachments)
  // - req.body (text fields like leave_type/start_date/end_date/reason)
  if (!isMultipart) return next();
  if (!uploadAttachments) {
    return next(
      new AppError({
        message: "File upload is not available on the server",
        statusCode: 500,
        error_code: "UPLOAD_HANDLER_UNAVAILABLE",
      })
    );
  } // multer missing => skip attachments

  // Ensure req.body exists even if no text fields are parsed for some reason.
  // This prevents downstream validators from crashing on `undefined`.
  req.body = req.body ?? {};

  return uploadAttachments.array("attachments", 5)(req, res, next);
}

const {
  validateApplyLeaveBody,
  validateLeaveIdParams,
  validateAttachmentIdParams,
  validateHistoryQuery,
  validateDivisionParams,
  validateUpsertApprovalConfigBody,
} = leaveValidations;

router.post(
  "/",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("leave.create"),
  optionalAttachmentsUpload,
  validateApplyLeaveBody,
  leaveController.applyLeave
);

router.post(
  "/apply",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("leave.create"),
  optionalAttachmentsUpload,
  validateApplyLeaveBody,
  leaveController.applyLeave
);

router.post(
  "/:id/cancel",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("leave.create"),
  validateLeaveIdParams,
  leaveController.cancelLeave
);

router.post(
  "/:id/approve",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("leave.approve"),
  validateLeaveIdParams,
  leaveController.approveLeave
);

router.post(
  "/:id/reject",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("leave.approve"),
  validateLeaveIdParams,
  leaveController.rejectLeave
);

router.get("/approver-options", authAndLoad, authorizePermission("leave.create"), leaveController.approverOptions);

router.get(
  "/approval-configs/meta",
  authAndLoad,
  authorizePermission("rbac.manage"),
  leaveController.approvalConfigMeta
);

router.get(
  "/approval-configs/:divisionId",
  authAndLoad,
  authorizePermission("rbac.manage"),
  validateDivisionParams,
  leaveController.getApprovalConfigByDivision
);

router.put(
  "/approval-configs/:divisionId",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("rbac.manage"),
  validateDivisionParams,
  validateUpsertApprovalConfigBody,
  leaveController.upsertApprovalConfigByDivision
);

router.get(
  "/history",
  authAndLoad,
  authorizePermission("leave.read"),
  validateHistoryQuery,
  leaveController.history
);

router.get(
  "/pending-approvals",
  authAndLoad,
  authorizePermission("leave.approve"),
  leaveController.pendingApprovals
);

router.get(
  "/non-pending-history",
  authAndLoad,
  authorizePermission("leave.approve"),
  validateHistoryQuery,
  leaveController.nonPendingHistory
);

router.get(
  "/attachments/:attachmentId/file",
  authAndLoad,
  authorizePermission("leave.read"),
  validateAttachmentIdParams,
  leaveController.serveAttachmentFile
);

router.get(
  "/dashboard-summary",
  authAndLoad,
  authorizePermission("leave.read"),
  leaveController.dashboardSummary
);

module.exports = { router };

