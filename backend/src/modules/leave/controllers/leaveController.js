const path = require("path");
const fs = require("fs");
const { sendSuccess } = require("../../../utils/response");
const leaveService = require("../services/leaveService");
const { AppError } = require("../../../utils/errors");

async function applyLeave(req, res, next) {
  try {
    const uploadedFiles = Array.isArray(req.files) ? req.files : [];
    const result = await leaveService.applyLeave({
      authUserId: req.authUserId,
      body: req.validatedBody,
      attachments: uploadedFiles,
    });
    return sendSuccess(res, { message: "Leave requested", data: { leave_request_id: result.id } });
  } catch (err) {
    return next(err);
  }
}

async function cancelLeave(req, res, next) {
  try {
    const result = await leaveService.cancelLeave({
      authUserId: req.authUserId,
      leaveId: req.params.id,
    });
    return sendSuccess(res, { message: "Leave cancelled", data: result });
  } catch (err) {
    return next(err);
  }
}

async function approveLeave(req, res, next) {
  try {
    const result = await leaveService.approveOrReject({
      authUserId: req.authUserId,
      leaveId: req.params.id,
      decision: "approve",
    });
    return sendSuccess(res, { message: "Leave decision recorded", data: result });
  } catch (err) {
    return next(err);
  }
}

async function rejectLeave(req, res, next) {
  try {
    const result = await leaveService.approveOrReject({
      authUserId: req.authUserId,
      leaveId: req.params.id,
      decision: "reject",
    });
    return sendSuccess(res, { message: "Leave decision recorded", data: result });
  } catch (err) {
    return next(err);
  }
}

async function history(req, res, next) {
  try {
    const rows = await leaveService.getHistory({
      authUserId: req.authUserId,
      limit: req.validatedQuery?.limit,
    });
    return sendSuccess(res, { message: "Leave history retrieved", data: { records: rows } });
  } catch (err) {
    return next(err);
  }
}

async function nonPendingHistory(req, res, next) {
  try {
    const rows = await leaveService.getNonPendingHistory({
      authUserId: req.authUserId,
      permissions: Array.isArray(req.permissions) ? req.permissions : [],
      limit: req.validatedQuery?.limit,
    });
    return sendSuccess(res, { message: "Non-pending leave history retrieved", data: { records: rows } });
  } catch (err) {
    return next(err);
  }
}

async function pendingApprovals(req, res, next) {
  try {
    const rows = await leaveService.getPendingApprovals({
      authUserId: req.authUserId,
    });
    return sendSuccess(res, { message: "Pending approvals retrieved", data: { records: rows } });
  } catch (err) {
    return next(err);
  }
}

async function dashboardSummary(req, res, next) {
  try {
    const result = await leaveService.getDashboardSummary({
      authUserId: req.authUserId,
    });
    return sendSuccess(res, { message: "Dashboard summary retrieved", data: result });
  } catch (err) {
    return next(err);
  }
}

async function approverOptions(req, res, next) {
  try {
    const rows = await leaveService.getApproverOptions({
    });
    return sendSuccess(res, { message: "Approver options retrieved", data: { records: rows } });
  } catch (err) {
    return next(err);
  }
}

async function approvalConfigMeta(req, res, next) {
  try {
    const result = await leaveService.getApprovalConfigMeta({});
    return sendSuccess(res, { message: "Approval config meta retrieved", data: result });
  } catch (err) {
    return next(err);
  }
}

async function getApprovalConfigByDivision(req, res, next) {
  try {
    const config = await leaveService.getApprovalConfigByDivision({
      divisionId: req.params.divisionId,
    });
    return sendSuccess(res, { message: "Approval config retrieved", data: { config } });
  } catch (err) {
    return next(err);
  }
}

async function upsertApprovalConfigByDivision(req, res, next) {
  try {
    const config = await leaveService.upsertApprovalConfigByDivision({
      divisionId: req.params.divisionId,
      actorUserId: req.authUserId,
      body: req.validatedBody,
    });
    return sendSuccess(res, { message: "Approval config saved", data: { config } });
  } catch (err) {
    return next(err);
  }
}

async function serveAttachmentFile(req, res, next) {
  try {
    const fileInfo = await leaveService.getAttachmentFileInfo({
      authUserId: req.authUserId,
      permissions: Array.isArray(req.permissions) ? req.permissions : [],
      attachmentId: req.params.attachmentId,
    });

    const storagePath = String(fileInfo.storage_path || "");
    if (!storagePath || storagePath.includes("..") || storagePath.startsWith("/") || storagePath.includes("\\")) {
      throw new AppError({
        message: "Invalid file path",
        statusCode: 400,
        error_code: "INVALID_STORAGE_PATH",
      });
    }

    const absolutePath = path.join(process.cwd(), storagePath);
    if (!fs.existsSync(absolutePath)) {
      throw new AppError({
        message: "File not found",
        statusCode: 404,
        error_code: "FILE_NOT_FOUND",
      });
    }

    res.setHeader("Content-Type", fileInfo.mime_type || "application/octet-stream");
    res.setHeader("Content-Disposition", `inline; filename="${fileInfo.original_filename || "attachment"}"`);
    // Sensitive user documents: avoid caching in browsers/proxies.
    res.setHeader("Cache-Control", "no-store");

    return res.sendFile(absolutePath, (err) => {
      if (err) return next(err);
      return undefined;
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  applyLeave,
  cancelLeave,
  approveLeave,
  rejectLeave,
  history,
  nonPendingHistory,
  pendingApprovals,
  dashboardSummary,
  approverOptions,
  approvalConfigMeta,
  getApprovalConfigByDivision,
  upsertApprovalConfigByDivision,
  serveAttachmentFile,
};

