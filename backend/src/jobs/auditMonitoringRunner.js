const cron = require("node-cron");
const { pool } = require("../config/db");
const logger = require("../utils/logger");
const { verifyAuditLogChain } = require("../utils/verifyAuditLogChain");
const { logSecurityAlert } = require("../utils/securityAlertLogger");
const { uuidV4 } = require("../utils/uuidV4");

async function detectSuspiciousActivity() {
  const bruteWindowMinutes = Number(
    process.env.SECURITY_MONITOR_BRUTE_FORCE_WINDOW_MINUTES ?? 10
  );
  const bruteMinFailures = Number(
    process.env.SECURITY_MONITOR_BRUTE_FORCE_MIN_FAILURES ?? 10
  );

  const abuseWindowMinutes = Number(
    process.env.SECURITY_MONITOR_ABUSE_WINDOW_MINUTES ?? 10
  );
  const abuseMinDenied = Number(process.env.SECURITY_MONITOR_ABUSE_MIN_DENIED ?? 15);

  const bruteForceSql = `
    SELECT
      ip_address,
      COUNT(*)::int AS failedLogins
    FROM audit_logs
    WHERE deleted_at IS NULL
      AND action = 'auth_login_failed'
      AND created_at >= now() - interval '${bruteWindowMinutes} minutes'
      AND ip_address IS NOT NULL
    GROUP BY ip_address
    HAVING COUNT(*) >= ${bruteMinFailures}
    ORDER BY failedLogins DESC
    LIMIT 5
  `;

  const abuseSql = `
    SELECT
      ip_address,
      COUNT(*)::int AS deniedCount,
      -- uuid doesn't have a MAX() aggregate in this PG setup; cast for safety.
      MAX(actor_user_id::text) AS sample_actor_user_id
    FROM audit_logs
    WHERE deleted_at IS NULL
      AND action = 'authorization_denied'
      AND created_at >= now() - interval '${abuseWindowMinutes} minutes'
      AND ip_address IS NOT NULL
    GROUP BY ip_address
    HAVING COUNT(*) >= ${abuseMinDenied}
    ORDER BY deniedCount DESC
    LIMIT 5
  `;

  const [brute, abuse] = await Promise.all([
    pool.query(bruteForceSql),
    pool.query(abuseSql),
  ]);

  const alerts = [];
  if (brute.rows.length > 0) alerts.push({ pattern: "brute_force_login", results: brute.rows });
  if (abuse.rows.length > 0) alerts.push({ pattern: "privilege_abuse_authorization_denied", results: abuse.rows });
  return alerts;
}

async function verifyAndAlertSystem() {
  try {
      const verifyResult = await verifyAuditLogChain({ pageSize: 1000 });
      if (!verifyResult.valid) {
        logger.error({ event: "audit_chain_broken", issueType: verifyResult.issueType }, "Audit chain verification failed");

        const correlation_id = uuidV4();
        await logSecurityAlert({
          actorUserId: null,
          action: "audit_chain_broken",
          entityType: "audit_logs",
          entityId: verifyResult.brokenLogId || null,
          severity: "CRITICAL",
          pattern: String(verifyResult.issueType ?? "UNKNOWN"),
          metadata: {
            issueType: verifyResult.issueType,
            brokenLogId: verifyResult.brokenLogId,
            firstBrokenIndex: verifyResult.firstBrokenIndex,
          },
          request: { ip: null, userAgent: "audit-monitor" },
          correlationId: correlation_id,
        });
      }

      // Suspicious activity detection
      const alerts = await detectSuspiciousActivity();
      if (alerts.length > 0) {
        for (const a of alerts) {
          // Best-effort security telemetry; never fail the monitoring loop.
          const correlation_id = uuidV4();
          for (const row of a.results) {
            const ip = row?.ip_address ?? null;
            await logSecurityAlert({
              actorUserId: null,
              action: "suspicious_activity_detected",
              entityType: "security",
              entityId: null,
              severity: "MEDIUM",
              pattern: a.pattern,
              metadata: {
                // Includes aggregate rows for operator context.
                results: row,
              },
              request: { ip, userAgent: "audit-monitor" },
              correlationId: correlation_id,
            });
          }
        }
      }
    } catch (err) {
      logger.warn({ event: "audit_monitor_system_failed", error: err?.message }, "System monitoring failed");
  }
}

function startAuditMonitoring() {
  // Every 5 minutes high security.
  cron.schedule("*/5 * * * *", async () => {
    try {
      logger.info({ event: "audit_monitor_tick" }, "Audit monitoring tick");
      await verifyAndAlertSystem();
    } catch (err) {
      logger.warn({ event: "audit_monitor_run_failed", error: err?.message }, "Audit monitoring run failed");
    }
  });
}

if (require.main === module) {
  try {
    startAuditMonitoring();
    logger.info({ event: "audit_monitor_started" }, "Audit monitoring started");
  } catch (e) {
    logger.error({ event: "audit_monitor_boot_failed", error: e?.message }, "Failed to start");
    process.exit(1);
  }
}

module.exports = { detectSuspiciousActivity, verifyAndAlertSystem, startAuditMonitoring };

