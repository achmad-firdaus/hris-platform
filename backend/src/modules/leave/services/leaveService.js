const logger = require("../../../utils/logger");
const { AppError } = require("../../../utils/errors");
const leaveRepository = require("../repositories/leaveRepository");
const authRepository = require("../../auth/repositories/authRepository");
const { pool } = require("../../../config/db");
const { logAuditAsync } = require("../../../utils/auditLogger");
const path = require("path");

function invalidLeaveActionError() {
  return new AppError({
    message: "Unable to process request",
    statusCode: 400,
    error_code: "LEAVE_INVALID_ACTION",
  });
}

function mapDbErrorToSafeAppError(err) {
  const code = err && err.code;

  if (code === "OVERLAPPING_LEAVE") {
    return new AppError({
      message: "Overlapping leave request",
      statusCode: 409,
      error_code: "LEAVE_OVERLAP",
    });
  }

  if (code === "CANCELLATION_FORBIDDEN") {
    return new AppError({ message: "Access denied", statusCode: 403, error_code: "ACCESS_DENIED" });
  }

  if (code === "INVALID_LEAVE_CANCELLATION" || code === "INVALID_LEAVE_STATE") {
    return invalidLeaveActionError();
  }

  if (code === "INVALID_APPROVAL_ROW" || code === "APPROVAL_ORDER_VIOLATION") {
    return invalidLeaveActionError();
  }

  if (code === "INVALID_APPROVER_USER") {
    return new AppError({
      message: "Invalid approver selection",
      statusCode: 400,
      error_code: "INVALID_APPROVER_SELECTION",
    });
  }

  if (code === "APPROVER_FORBIDDEN") {
    return new AppError({
      message: "Access denied",
      statusCode: 403,
      error_code: "ACCESS_DENIED",
    });
  }

  if (code === "APPROVAL_CONFIG_NOT_FOUND" || code === "INVALID_APPROVAL_CONFIG") {
    return new AppError({
      message: "Approval configuration is invalid",
      statusCode: 400,
      error_code: "INVALID_APPROVAL_CONFIG",
    });
  }

  if (code === "EMPLOYEE_DIVISION_NOT_SET") {
    return new AppError({
      message: "Employee division is not assigned",
      statusCode: 400,
      error_code: "DIVISION_REQUIRED",
    });
  }

  // Postgres unique violation (exact duplicate range per tenant+employee+type)
  if (err && err.code === "23505") {
    return new AppError({
      message: "Duplicate request",
      statusCode: 409,
      error_code: "LEAVE_DUPLICATE",
    });
  }

  return null;
}

function inclusiveRequestedDays(startIso, endIso) {
  const s = new Date(startIso);
  const e = new Date(endIso);
  const ms = e.getTime() - s.getTime();
  return Math.floor(ms / (24 * 60 * 60 * 1000)) + 1;
}

async function checkLeaveQuota({ employeeId, leave_type, start_date, end_date }) {
  // Enterprise note:
  // This is a basic quota check. It uses system settings keys:
  // - leave_quota_<leave_type> = { "days": <number> }
  // Falls back to leave_quota_default_days.
  const requestedDays = inclusiveRequestedDays(start_date, end_date);

  const key = `leave_quota_${leave_type}`;
  const quotaSql = `
    SELECT
      NULLIF(value->>'days','')::numeric AS quotaDays
    FROM app_settings
    WHERE key = $1
      AND deleted_at IS NULL
    LIMIT 1
  `;

  const tenantQuotaRes = await pool.query(quotaSql, [key]);
  const tenantQuota = tenantQuotaRes.rows[0]?.quotaDays;

  const defaultQuotaRes = await pool.query(quotaSql, ["leave_quota_default_days"]);
  const defaultQuota = defaultQuotaRes.rows[0]?.quotaDays;

  const quotaDays = Number(tenantQuota ?? defaultQuota ?? 20);

  if (!Number.isFinite(quotaDays) || quotaDays <= 0) {
    // If misconfigured, fail closed.
    throw invalidLeaveActionError();
  }

  const now = new Date();
  const year = now.getUTCFullYear();
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const usedSql = `
    SELECT COALESCE(SUM(requested_days), 0)::numeric(10,2) AS usedDays
    FROM leave_requests
    WHERE employee_id = $1
      AND leave_type = $2
      AND status = 'approved'
      AND deleted_at IS NULL
      AND start_date >= $3::date
      AND end_date <= $4::date
  `;
  const usedRes = await pool.query(usedSql, [employeeId, leave_type, yearStart, yearEnd]);
  const usedDays = Number(usedRes.rows[0]?.usedDays ?? 0);

  if (requestedDays > quotaDays - usedDays) {
    throw invalidLeaveActionError();
  }
}

async function applyLeave({ authUserId, body, attachments = [] }) {
  const employeeIdRow = await authRepository.findEmployeeIdByAuthUserId({ authUserId });
  const employeeId = employeeIdRow?.employee_id;
  if (!employeeId) throw invalidLeaveActionError();

  await checkLeaveQuota({
    employeeId,
    leave_type: body.leave_type,
    start_date: body.start_date,
    end_date: body.end_date,
  });

  try {
    const attachmentMeta = Array.isArray(attachments)
      ? attachments
          .filter((f) => f && f.mimetype && f.originalname)
          .map((f) => {
            const mime = String(f.mimetype || "");
            const fileKind = mime.startsWith("image/") ? "image" : mime === "application/pdf" ? "pdf" : "unknown";
            const filename = f.filename || path.basename(f.path || "");
            const storagePath = filename ? path.posix.join("uploads", "leave", filename) : "";
            return {
              file_kind: fileKind,
              mime_type: mime,
              original_filename: String(f.originalname || ""),
              storage_path: storagePath,
              size_bytes: Number(f.size || 0),
            };
          })
          .filter((m) => m.storage_path)
      : [];

    const leave = await leaveRepository.applyLeave({
      authUserId,
      employeeId,
      leave_type: body.leave_type,
      start_date: body.start_date,
      end_date: body.end_date,
      reason: body.reason,
      attachments: attachmentMeta,
    });
    logger.info({ event: "leave_created", employeeId }, "Leave request created");

    logAuditAsync({
      actorUserId: authUserId,
      action: "leave_applied",
      entityType: "leave",
      entityId: leave.id,
      metadata: {
        leave_type: leave.leave_type,
        start_date: String(leave.start_date),
        end_date: String(leave.end_date),
      },
      request: { ip: null, userAgent: null },
    });

    return leave;
  } catch (err) {
    logger.warn({ event: "leave_apply_failed", authUserId }, "Leave apply failed");
    const mapped = mapDbErrorToSafeAppError(err);
    if (mapped) throw mapped;
    throw invalidLeaveActionError();
  }
}

async function cancelLeave({ authUserId, leaveId }) {
  try {
    const result = await leaveRepository.cancelLeave({ authUserId, leaveId });
    logger.info({ event: "leave_cancelled", authUserId, leaveId }, "Leave cancelled");

    logAuditAsync({
      actorUserId: authUserId,
      action: "leave_cancelled",
      entityType: "leave",
      entityId: leaveId,
      metadata: {},
      request: { ip: null, userAgent: null },
    });

    return result;
  } catch (err) {
    logger.warn({ event: "leave_cancel_failed", authUserId, leaveId }, "Leave cancel failed");
    const mapped = mapDbErrorToSafeAppError(err);
    if (mapped) throw mapped;
    throw invalidLeaveActionError();
  }
}

async function approveOrReject({ authUserId, leaveId, decision }) {
  const dbDecision = decision === "reject" ? "rejected" : "approved";

  try {
    const result = await leaveRepository.decideLeave({ authUserId, leaveId, decision: dbDecision });
    logger.info({ event: `leave_${decision}_action`, authUserId, leaveId }, "Leave decision action");

    logAuditAsync({
      actorUserId: authUserId,
      action: `leave_${decision}_recorded`,
      entityType: "leave",
      entityId: leaveId,
      metadata: {},
      request: { ip: null, userAgent: null },
    });

    return result;
  } catch (err) {
    logger.warn({ event: "leave_decision_failed", authUserId, leaveId, decision }, "Leave decision failed");
    const mapped = mapDbErrorToSafeAppError(err);
    if (mapped) throw mapped;
    throw invalidLeaveActionError();
  }
}

async function getHistory({ authUserId, limit }) {
  // "My Leave History" must always be limited to the logged-in user's own employee_id,
  // regardless of wildcard permissions like "*".
  const employeeIdRow = await authRepository.findEmployeeIdByAuthUserId({ authUserId });
  const employeeId = employeeIdRow?.employee_id || null;
  if (!employeeId) return [];

  const rows = await leaveRepository.listHistory({ limit, employeeId });
  return rows.map((r) => ({
    id: r.id,
    employee_code: r.employee_code,
    first_name: r.first_name,
    last_name: r.last_name,
    leave_type: r.leave_type,
    start_date: r.start_date,
    end_date: r.end_date,
    reason: r.reason,
    requested_days: r.requested_days,
    status: r.status,
    created_at: r.created_at,
    approvals: Array.isArray(r.approvals) ? r.approvals : [],
    attachments: Array.isArray(r.attachments) ? r.attachments : [],
  }));
}

async function getNonPendingHistory({ authUserId, permissions = [], limit }) {
  // For non-pending history, restrict results to the same division as the logged-in user.
  // Only roles with explicit permission can view all divisions.
  // (We intentionally do not rely on wildcard '*' so behavior is deterministic.)
  const canViewAllDivisions = Array.isArray(permissions) && permissions.includes("leave.read_all_divisions");

  let divisionId = null;
  if (!canViewAllDivisions) {
    const sql = `
      SELECT e.division_id
      FROM auth_users au
      JOIN employees e
        ON e.id = au.employee_id
       AND e.deleted_at IS NULL
      WHERE au.id = $1
        AND au.deleted_at IS NULL
        AND au.is_active = true
      LIMIT 1
    `;
    const res = await pool.query(sql, [authUserId]);
    divisionId = res.rows[0]?.division_id || null;
  }

  const rows = await leaveRepository.listNonPendingHistory({
    limit,
    divisionId,
    canViewAllDivisions,
  });
  return rows.map((r) => ({
    id: r.id,
    employee_code: r.employee_code,
    first_name: r.first_name,
    last_name: r.last_name,
    leave_type: r.leave_type,
    start_date: r.start_date,
    end_date: r.end_date,
    reason: r.reason,
    requested_days: r.requested_days,
    status: r.status,
    created_at: r.created_at,
    approvals: Array.isArray(r.approvals) ? r.approvals : [],
    attachments: Array.isArray(r.attachments) ? r.attachments : [],
  }));
}

async function getPendingApprovals({ authUserId }) {
  const rows = await leaveRepository.listPendingApprovals({ authUserId, limit: 50 });
  return rows.map((r) => ({
    leave_request_id: r.leave_request_id,
    employee_code: r.employee_code,
    first_name: r.first_name,
    last_name: r.last_name,
    leave_type: r.leave_type,
    start_date: r.start_date,
    end_date: r.end_date,
    step_order: r.step_order,
    approval_status: r.approval_status,
    approvals: Array.isArray(r.approvals) ? r.approvals : [],
    attachments: Array.isArray(r.attachments) ? r.attachments : [],
  }));
}

async function getAttachmentFileInfo({ authUserId, permissions = [], attachmentId }) {
  const attachment = await leaveRepository.getAttachmentWithLeaveOwner({ attachmentId });
  if (!attachment) {
    throw new AppError({ message: "Attachment not found", statusCode: 404, error_code: "ATTACHMENT_NOT_FOUND" });
  }

  const canViewAllLeaves = permissions.includes("*") || permissions.includes("leave.approve");
  if (!canViewAllLeaves) {
    const employeeIdRow = await authRepository.findEmployeeIdByAuthUserId({ authUserId });
    const employeeId = employeeIdRow?.employee_id;
    if (!employeeId || String(employeeId) !== String(attachment.leave_employee_id)) {
      throw new AppError({ message: "Access denied", statusCode: 403, error_code: "ACCESS_DENIED" });
    }
  }

  return {
    id: attachment.id,
    file_kind: attachment.file_kind,
    mime_type: attachment.mime_type,
    original_filename: attachment.original_filename,
    storage_path: attachment.storage_path,
    size_bytes: attachment.size_bytes,
  };
}

async function getDashboardSummary({ authUserId }) {
  const result = await leaveRepository.getDashboardSummary({ authUserId });
  const totals = result?.totals || {};
  const pending = Number(totals.pending || 0);
  const approved = Number(totals.approved || 0);
  const rejected = Number(totals.rejected || 0);
  const cancelled = Number(totals.cancelled || 0);

  return {
    cards: [
      {
        key: "pending",
        label: "Pending Requests",
        value: pending,
        tone: "warning",
      },
      {
        key: "approved",
        label: "Approved Requests",
        value: approved,
        tone: "success",
      },
      {
        key: "pending_approvals",
        label: "Need Your Approval",
        value: Number(result?.pending_approvals_count || 0),
        tone: "neutral",
      },
    ],
    chart: [
      { name: "Pending", value: pending },
      { name: "Approved", value: approved },
      { name: "Rejected", value: rejected },
      { name: "Cancelled", value: cancelled },
    ],
    stats: {
      total_requests: pending + approved + rejected + cancelled,
      pending_approvals_count: Number(result?.pending_approvals_count || 0),
      my_pending_requests_count: Number(result?.my_pending_requests_count || 0),
    },
    upcoming: Array.isArray(result?.upcoming) ? result.upcoming : [],
  };
}

async function getApproverOptions() {
  const rows = await leaveRepository.listApproverOptions();
  return rows.map((r) => ({
    user_id: r.user_id,
    email: r.email,
    role: r.role,
    employee_code: r.employee_code,
    first_name: r.first_name,
    last_name: r.last_name,
    display_name:
      [r.first_name, r.last_name].filter(Boolean).join(" ").trim() || r.email || "Unknown user",
  }));
}

async function getApprovalConfigMeta() {
  const [divisions, users] = await Promise.all([
    leaveRepository.listDivisions(),
    leaveRepository.listApproverOptions(),
  ]);
  return {
    divisions: divisions.map((d) => ({ id: d.id, name: d.name })),
    users: users.map((r) => ({
      user_id: r.user_id,
      email: r.email,
      role: r.role,
      employee_code: r.employee_code,
      first_name: r.first_name,
      last_name: r.last_name,
      display_name:
        [r.first_name, r.last_name].filter(Boolean).join(" ").trim() || r.email || "Unknown user",
    })),
  };
}

async function getApprovalConfigByDivision({ divisionId }) {
  const config = await leaveRepository.getActiveApprovalConfigByDivision({ divisionId });
  if (!config) return null;
  return {
    id: config.id,
    division_id: config.division_id,
    name: config.name,
    is_active: config.is_active,
    steps: Array.isArray(config.steps) ? config.steps : [],
  };
}

async function upsertApprovalConfigByDivision({ divisionId, actorUserId, body }) {
  try {
    const config = await leaveRepository.upsertApprovalConfigByDivision({
      divisionId,
      name: body.name,
      steps: body.steps,
    });
    logAuditAsync({
      actorUserId,
      action: "leave_approval_config_updated",
      entityType: "approval_config",
      entityId: config.id,
      metadata: { division_id: divisionId, step_count: body.steps.length },
      request: { ip: null, userAgent: null },
    });
    return config;
  } catch (err) {
    const mapped = mapDbErrorToSafeAppError(err);
    if (mapped) throw mapped;
    throw invalidLeaveActionError();
  }
}

module.exports = {
  applyLeave,
  cancelLeave,
  approveOrReject,
  getHistory,
  getNonPendingHistory,
  getPendingApprovals,
  getAttachmentFileInfo,
  getDashboardSummary,
  getApproverOptions,
  getApprovalConfigMeta,
  getApprovalConfigByDivision,
  upsertApprovalConfigByDivision,
};

