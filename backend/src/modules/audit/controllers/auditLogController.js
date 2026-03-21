const { sendSuccess } = require("../../../utils/response");
const { listAuditLogs } = require("../services/auditLogService");
const { verifyAuditLogChain } = require("../../../utils/verifyAuditLogChain");
const { logSecurityAlert } = require("../../../utils/securityAlertLogger");

async function getAuditLogs(req, res, next) {
  try {
    const result = await listAuditLogs({
      query: req.validatedQuery,
    });
    return sendSuccess(res, { message: "Audit logs retrieved", data: result });
  } catch (err) {
    return next(err);
  }
}

async function verifyChain(req, res, next) {
  try {
    const result = await verifyAuditLogChain({ pageSize: 500 });

    if (!result.valid) {
      await logSecurityAlert({
        actorUserId: req.authUserId || null,
        action: "audit_chain_broken",
        entityType: "audit_logs",
        entityId: result.brokenLogId || null,
        severity: "CRITICAL",
        pattern: String(result.issueType ?? "UNKNOWN"),
        metadata: {
          issueType: result.issueType,
          brokenLogId: result.brokenLogId,
          firstBrokenIndex: result.firstBrokenIndex,
        },
        request: { ip: req.ip, userAgent: req.get?.("user-agent"), reqId: req.headers?.["x-request-id"] },
      });
    }

    return sendSuccess(res, {
      message: "Audit chain verification completed",
      data: {
        valid: result.valid,
        checked: result.checked,
        ...(result.valid
          ? {}
          : {
              issueType: result.issueType,
            }),
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getAuditLogs, verifyChain };

