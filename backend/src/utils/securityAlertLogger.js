const { pool } = require("../config/db");
const logger = require("./logger");
const { uuidV4 } = require("./uuidV4");

const DEDUP_WINDOW_MINUTES = Number(process.env.SECURITY_ALERT_DEDUP_WINDOW_MINUTES ?? 10);

function sanitizeMetadata(metadata) {
  if (!metadata || typeof metadata !== "object") return {};
  const clone = { ...metadata };

  // Remove sensitive keys (defense-in-depth; callers should not pass secrets).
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

  // Cap large strings to limit log injection / payload size.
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

/**
 * Append-only security alert insertion with deduplication.
 * Dedupe key: (action, metadata.pattern, ip_address) within DEDUP_WINDOW_MINUTES.
 */
async function logSecurityAlert({ actorUserId, action, severity, pattern, entityType, entityId, metadata, request, correlationId }) {
  const ip_address = sanitizeIp(request?.ip || request?.headers?.["x-forwarded-for"]);
  const user_agent = typeof request?.get === "function" ? request.get("user-agent") : request?.userAgent;
  const reqId = request?.reqId ?? null;

  const finalCorrelationId = correlationId || uuidV4();

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize per alert key to prevent concurrent duplicates.
    const lockKey = `${action}|${pattern}|${ip_address ?? "null"}`;
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lockKey]);

    const checkRes = await client.query(
      `
        SELECT
          metadata->>'correlation_id' AS correlation_id
        FROM audit_logs
        WHERE deleted_at IS NULL
          AND action = $1
          AND created_at >= now() - ($2::int * interval '1 minute')
          AND ip_address IS NOT DISTINCT FROM $3
          AND metadata->>'pattern' = $4
        LIMIT 1
      `,
      [action, DEDUP_WINDOW_MINUTES, ip_address, pattern]
    );

    if (checkRes.rows.length > 0) {
      await client.query("COMMIT");
      return { inserted: false, deduped: true, correlation_id: checkRes.rows[0].correlation_id || null };
    }

    const safeMetadata = sanitizeMetadata({
      ...(metadata ?? {}),
      severity,
      pattern,
      correlation_id: finalCorrelationId,
    });

    await client.query(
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
        entityType || "security",
        entityId || null,
        reqId,
        ip_address,
        user_agent || null,
        JSON.stringify(safeMetadata),
      ]
    );

    await client.query("COMMIT");
    return { inserted: true, deduped: false, correlation_id: finalCorrelationId };
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback error
    }
    logger.warn({ event: "security_alert_insert_failed", action, pattern, error: err?.message }, "Failed to insert security alert");
    return { inserted: false, deduped: false, correlation_id: finalCorrelationId, error: err?.message };
  } finally {
    client.release();
  }
}

function logSecurityAlertAsync(args) {
  void logSecurityAlert(args).catch((err) => {
    logger.warn({ event: "security_alert_insert_async_failed", error: err?.message }, "Security alert insertion failed");
  });
}

module.exports = { logSecurityAlert, logSecurityAlertAsync, DEDUP_WINDOW_MINUTES };

