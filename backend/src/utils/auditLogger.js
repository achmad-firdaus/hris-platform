const { pool } = require("../config/db");
const logger = require("./logger");

function sanitizeMetadata(metadata) {
  if (!metadata || typeof metadata !== "object") return {};
  const clone = { ...metadata };

  // Remove sensitive keys
  const sensitiveKeys = new Set([
    "password",
    "password_hash",
    "refreshToken",
    "refresh_token",
    "authorization",
    "token",
    "accessToken",
    "JWT_SECRET",
    "REFRESH_TOKEN_SECRET",
  ]);

  for (const key of Object.keys(clone)) {
    if (sensitiveKeys.has(key)) delete clone[key];
  }

  // Cap large strings to reduce risk of log injection/overuse.
  for (const [k, v] of Object.entries(clone)) {
    if (typeof v === "string" && v.length > 500) clone[k] = `${v.slice(0, 500)}...`;
  }

  return clone;
}

function sanitizeIp(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed;
}

async function logAuditOnce({ actorUserId, action, entityType, entityId, metadata, request }) {
  const ip_address = sanitizeIp(request?.ip || request?.headers?.["x-forwarded-for"]);
  const user_agent = typeof request?.get === "function" ? request.get("user-agent") : request?.userAgent;

  const safeMetadata = sanitizeMetadata(metadata);

  // Hash-chain fields are populated by DB trigger.
  await pool.query(
    `
    INSERT INTO audit_logs (
      actor_user_id,
      action,
      entity_type,
      entity_id,
      request_id,
      ip_address,
      user_agent,
      metadata
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
    `,
    [
      actorUserId || null,
      action,
      entityType || null,
      entityId || null,
      request?.reqId || null,
      ip_address,
      user_agent || null,
      JSON.stringify(safeMetadata),
    ]
  );
}

// Non-blocking: never fail the main request.
function logAuditAsync(args) {
  void logAuditOnce(args).catch((err) => {
    logger.warn({ event: "auditlog_failed", error: err?.message }, "Audit logging failed (non-blocking)");
  });
}

module.exports = { logAuditAsync, logAuditOnce };

