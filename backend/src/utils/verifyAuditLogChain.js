const crypto = require("crypto");
const { pool } = require("../config/db");

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/**
 * verifyAuditLogChain()
 * - Streams audit_logs in created_at ASC order.
 * - Recomputes the DB hash-chain trigger input:
 *   digest(prev || '|' || action || '|' || entity_type || '|' || entity_id::text || '|' || created_at::text || '|' || metadata::text, 'sha256')
 * - Detects:
 *   - PREVIOUS_HASH mismatch (missing entries / tampering)
 *   - CURRENT_HASH mismatch (tampering)
 *
 * Returns:
 *  { valid: true, checked: n }
 *  { valid: false, firstBrokenIndex, brokenLogId, issueType, expectedPrev, gotPrev, expectedHash, gotHash }
 */
async function verifyAuditLogChain({ pageSize = 500 } = {}) {
  // Keep cursor timestamp as a string (created_at::text) to avoid pg Date precision loss.
  let cursorCreatedAt = null;
  let cursorId = null;
  let expectedPrev = ""; // trigger sets prev := COALESCE(prev,'')
  let index = 0;

  while (true) {
    const params = [];
    let idx = 1;
    let where = `deleted_at IS NULL`;
    if (cursorCreatedAt && cursorId) {
      where += ` AND (created_at, id) > ($${idx}::timestamptz, $${idx + 1}::uuid)`;
      params.push(cursorCreatedAt, cursorId);
      idx += 2;
    }

    const sql = `
      SELECT
        id,
        actor_user_id,
        action,
        entity_type,
        entity_id,
        previous_hash,
        current_hash,
        created_at::text AS created_at_text,
        metadata::text AS metadata_text
      FROM audit_logs
      WHERE ${where}
      ORDER BY created_at ASC, id ASC
      LIMIT $${idx}::int
    `;

    params.push(pageSize);

    const res = await pool.query(sql, params);
    if (res.rows.length === 0) break;

    for (const row of res.rows) {
      const prevStored = row.previous_hash ?? "";
      const gotPrev = prevStored;

      if (index === 0) {
        // First row should chain from empty string.
        if (gotPrev !== expectedPrev) {
          return {
            valid: false,
            checked: index,
            firstBrokenIndex: index,
            brokenLogId: row.id,
            issueType: "PREVIOUS_HASH_MISMATCH",
            expectedPrev,
            gotPrev,
          };
        }
      } else {
        if (gotPrev !== expectedPrev) {
          return {
            valid: false,
            checked: index,
            firstBrokenIndex: index,
            brokenLogId: row.id,
            issueType: "PREVIOUS_HASH_MISMATCH",
            expectedPrev,
            gotPrev,
          };
        }
      }

      const action = row.action ?? "";
      const entityType = row.entity_type ?? "";
      const entityIdText = row.entity_id ? row.entity_id.toString() : "";
      const tsText = row.created_at_text ?? "";
      const dataText = row.metadata_text ?? "{}";

      const digestInput = `${prevStored}|${action}|${entityType}|${entityIdText}|${tsText}|${dataText}`;
      const expectedHash = sha256Hex(digestInput);
      const gotHash = row.current_hash ?? null;

      if (gotHash !== expectedHash) {
        return {
          valid: false,
          checked: index,
          firstBrokenIndex: index,
          brokenLogId: row.id,
          issueType: "CURRENT_HASH_MISMATCH",
          expectedPrev,
          gotPrev,
          expectedHash,
          gotHash,
        };
      }

      expectedPrev = gotHash; // next row should link to this one
      cursorCreatedAt = row.created_at_text ?? null;
      cursorId = row.id;
      index += 1;
    }
  }

  return { valid: true, checked: index };
}

module.exports = { verifyAuditLogChain };

