const { getAuditLogsPage } = require("../repositories/auditLogRepository");

async function listAuditLogs({ query }) {
  const {
    from_date,
    to_date,
    user_id,
    action,
    entity_type,
    limit,
    cursor,
    include_hash,
  } = query;

  const { records, nextCursor } = await getAuditLogsPage({
    from_date,
    to_date,
    user_id,
    action,
    entity_type,
    limit,
    cursor,
    include_hash,
  });

  return {
    records: records.map((r) => ({
      id: r.id,
      user_id: r.actor_user_id,
      action: r.action,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      metadata: r.metadata,
      created_at: r.created_at,
      ...(include_hash ? { hash: r.current_hash } : {}),
    })),
    nextCursor,
  };
}

module.exports = { listAuditLogs };

