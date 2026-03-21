const { pool } = require("../../../config/db");
const { AppError } = require("../../../utils/errors");

function encodeCursor({ createdAt, id }) {
  return Buffer.from(JSON.stringify({ createdAt, id }), "utf8").toString("base64url");
}

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const json = Buffer.from(cursor, "base64url").toString("utf8");
    const parsed = JSON.parse(json);
    if (!parsed?.createdAt || !parsed?.id) return null;
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    return null;
  }
}

async function getAuditLogsPage({
  from_date,
  to_date,
  user_id,
  action,
  entity_type,
  limit,
  cursor,
  include_hash,
}) {
  const decoded = decodeCursor(cursor);
  if (cursor && !decoded) {
    throw new AppError({ message: "Invalid cursor", statusCode: 400, error_code: "INVALID_PARAMS" });
  }

  const selectCols = [
    "id",
    "actor_user_id",
    "action",
    "entity_type",
    "entity_id",
    "metadata",
    "created_at",
    "created_at::text AS created_at_text",
  ];
  if (include_hash) selectCols.push("current_hash");

  const params = [];
  const whereParts = ["deleted_at IS NULL"];

  let idx = 1;
  if (from_date) {
    whereParts.push(`created_at >= $${idx}::date`);
    params.push(from_date);
    idx += 1;
  }
  if (to_date) {
    // inclusive to_date by using < (to_date + 1)
    whereParts.push(`created_at < ($${idx}::date + interval '1 day')`);
    params.push(to_date);
    idx += 1;
  }
  if (user_id) {
    whereParts.push(`actor_user_id = $${idx}`);
    params.push(user_id);
    idx += 1;
  }
  if (action) {
    whereParts.push(`action = $${idx}`);
    params.push(action);
    idx += 1;
  }
  if (entity_type) {
    whereParts.push(`entity_type = $${idx}`);
    params.push(entity_type);
    idx += 1;
  }

  if (decoded) {
    // Cursor based on (created_at, id) ordering
    whereParts.push(`(created_at, id) > ($${idx}::timestamptz, $${idx + 1}::uuid)`);
    params.push(decoded.createdAt, decoded.id);
    idx += 2;
  }

  const sql = `
    SELECT ${selectCols.join(", ")}
    FROM audit_logs
    WHERE ${whereParts.join(" AND ")}
    ORDER BY created_at ASC, id ASC
    LIMIT $${idx}
  `;
  params.push(limit + 1); // fetch one extra to determine nextCursor

  const res = await pool.query(sql, params);
  const rows = res.rows;
  const hasNext = rows.length > limit;
  const page = hasNext ? rows.slice(0, limit) : rows;
  const nextCursor = hasNext
    ? encodeCursor({
        createdAt: rows[rows.length - 1].created_at_text || rows[rows.length - 1].created_at,
        id: rows[rows.length - 1].id,
      })
    : null;

  return { records: page, nextCursor };
}

module.exports = { getAuditLogsPage };

