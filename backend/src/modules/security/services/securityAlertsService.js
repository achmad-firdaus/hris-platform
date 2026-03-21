const { getSecurityAlertsPage } = require("../repositories/securityAlertsRepository");

async function listSecurityAlerts({ query }) {
  const { severity, from_date, to_date, pattern, limit, cursor } = query;

  const { records, nextCursor } = await getSecurityAlertsPage({
    severity,
    from_date,
    to_date,
    pattern,
    limit,
    cursor,
  });

  return {
    records: records.map((r) => ({
      id: r.id,
      action: r.action,
      severity: r.metadata?.severity ?? null,
      pattern: r.metadata?.pattern ?? null,
      correlation_id: r.metadata?.correlation_id ?? null,
      metadata: r.metadata ?? {},
      created_at: r.created_at,
    })),
    nextCursor,
  };
}

module.exports = { listSecurityAlerts };

