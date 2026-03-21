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

async function getSecurityAlertsPage({
  severity,
  from_date,
  to_date,
  pattern,
  limit,
  cursor,
}) {
  const decoded = decodeCursor(cursor);
  if (cursor && !decoded) {
    throw new AppError({ message: "Invalid cursor", statusCode: 400, error_code: "INVALID_PARAMS" });
  }

  const selectCols = [
    "id",
    "action",
    "metadata",
    "created_at",
    "created_at::text AS created_at_text",
  ];

  const params = [];
  const whereParts = [
    "deleted_at IS NULL",
    `action IN ('audit_chain_broken','suspicious_activity_detected','rate_limit_exceeded')`,
  ];

  let idx = 1;
  if (severity) {
    whereParts.push(`metadata->>'severity' = $${idx}`);
    params.push(severity);
    idx += 1;
  }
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
  if (pattern) {
    whereParts.push(`metadata->>'pattern' = $${idx}`);
    params.push(pattern);
    idx += 1;
  }

  if (decoded) {
    // Cursor based on (created_at, id) ordering.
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

  params.push(limit + 1); // fetch one extra to determine next cursor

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

module.exports = { getSecurityAlertsPage };

