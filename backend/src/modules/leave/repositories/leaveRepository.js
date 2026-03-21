const { pool } = require("../../../config/db");

function daysInclusive(startIso, endIso) {
  const s = new Date(startIso);
  const e = new Date(endIso);
  const ms = e.getTime() - s.getTime();
  return Math.floor(ms / (24 * 60 * 60 * 1000)) + 1;
}

async function resolveEmployeeIdForAuth({ authUserId }) {
  const sql = `
    SELECT employee_id
    FROM auth_users
    WHERE id = $1
      AND deleted_at IS NULL
      AND is_active = true
      AND employee_id IS NOT NULL
    LIMIT 1
  `;
  const res = await pool.query(sql, [authUserId]);
  return res.rows[0]?.employee_id || null;
}

async function applyLeave({ authUserId, employeeId, leave_type, start_date, end_date, reason, attachments = [] }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const overlapSql = `
      SELECT 1
      FROM leave_requests lr
      WHERE lr.employee_id = $1
        AND lr.deleted_at IS NULL
        AND lr.status IN ('pending', 'approved')
        AND lr.start_date <= $3::date
        AND lr.end_date >= $2::date
      FOR UPDATE
      LIMIT 1
    `;
    const overlapRes = await client.query(overlapSql, [employeeId, start_date, end_date]);
    if (overlapRes.rows.length > 0) {
      const err = new Error("OVERLAPPING_LEAVE");
      err.code = "OVERLAPPING_LEAVE";
      throw err;
    }

    const insertLeaveSql = `
      INSERT INTO leave_requests (
        employee_id,
        leave_type,
        start_date,
        end_date,
        reason,
        requested_days,
        status,
        submitted_by_user_id
      )
      VALUES ($1,$2,$3::date,$4::date,$5,$6,'pending',$7)
      RETURNING id, employee_id, leave_type, start_date, end_date, status
    `;
    const requestedDays = daysInclusive(start_date, end_date);
    const leaveRes = await client.query(insertLeaveSql, [
      employeeId,
      leave_type,
      start_date,
      end_date,
      reason,
      requestedDays,
      authUserId,
    ]);
    const leaveRequest = leaveRes.rows[0];

    const configRes = await client.query(
      `
      SELECT ac.id
      FROM approval_configs ac
      JOIN divisions d
        ON d.id = ac.division_id
       AND d.deleted_at IS NULL
      JOIN employees e
        ON e.id = $1
       AND e.division_id = d.id
       AND e.deleted_at IS NULL
      WHERE ac.is_active = true
        AND ac.deleted_at IS NULL
      LIMIT 1
      `,
      [employeeId]
    );
    const configId = configRes.rows[0]?.id;
    if (!configId) {
      const err = new Error("APPROVAL_CONFIG_NOT_FOUND");
      err.code = "APPROVAL_CONFIG_NOT_FOUND";
      throw err;
    }

    const stepsRes = await client.query(
      `
      SELECT step_order, approver_user_id
      FROM approval_config_steps
      WHERE approval_config_id = $1
        AND deleted_at IS NULL
      ORDER BY step_order ASC
      `,
      [configId]
    );
    const steps = stepsRes.rows;
    if (!steps.length) {
      const err = new Error("INVALID_APPROVAL_CONFIG");
      err.code = "INVALID_APPROVAL_CONFIG";
      throw err;
    }

    for (let i = 0; i < steps.length; i += 1) {
      if (Number(steps[i].step_order) !== i + 1) {
        const err = new Error("INVALID_APPROVAL_CONFIG");
        err.code = "INVALID_APPROVAL_CONFIG";
        throw err;
      }
    }

    for (const row of steps) {
      await client.query(
        `
        INSERT INTO leave_approvals (
          leave_request_id,
          approval_level,
          approver_user_id,
          status,
          note,
          decided_at
        )
        VALUES ($1,$2,$3,'pending',NULL,NULL)
        `,
        [leaveRequest.id, row.step_order, row.approver_user_id]
      );
    }

    if (Array.isArray(attachments) && attachments.length > 0) {
      for (const a of attachments) {
        if (!a || !a.storage_path) continue;
        await client.query(
          `
          INSERT INTO leave_attachments (
            leave_request_id,
            file_kind,
            mime_type,
            original_filename,
            storage_path,
            size_bytes
          )
          VALUES ($1,$2,$3,$4,$5,$6)
          `,
          [leaveRequest.id, a.file_kind, a.mime_type, a.original_filename, a.storage_path, a.size_bytes]
        );
      }
    }

    await client.query("COMMIT");
    return leaveRequest;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function cancelLeave({ authUserId, leaveId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const employeeId = await resolveEmployeeIdForAuth({ authUserId });
    if (!employeeId) throw new Error("EMPLOYEE_NOT_FOUND");

    const lockLeaveSql = `
      SELECT id, status
      FROM leave_requests
      WHERE id = $1
        AND deleted_at IS NULL
        AND employee_id = $2
      FOR UPDATE
      LIMIT 1
    `;
    const leaveRes = await client.query(lockLeaveSql, [leaveId, employeeId]);
    const leave = leaveRes.rows[0];
    if (!leave || leave.status !== "pending") {
      const err = new Error("CANCELLATION_FORBIDDEN");
      err.code = "CANCELLATION_FORBIDDEN";
      throw err;
    }

    await client.query(
      `
      UPDATE leave_requests
      SET status = 'cancelled',
          decided_by_user_id = $2,
          decided_at = now()
      WHERE id = $1
        AND deleted_at IS NULL
      `,
      [leaveId, authUserId]
    );

    await client.query(
      `
      UPDATE leave_approvals
      SET status = 'rejected',
          decided_at = now()
      WHERE leave_request_id = $1
        AND deleted_at IS NULL
      `,
      [leaveId]
    );

    await client.query("COMMIT");
    return { id: leaveId, status: "cancelled" };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function decideLeave({ authUserId, leaveId, decision }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const leaveRes = await client.query(
      `
      SELECT id, status
      FROM leave_requests
      WHERE id = $1
        AND deleted_at IS NULL
      FOR UPDATE
      LIMIT 1
      `,
      [leaveId]
    );
    const leave = leaveRes.rows[0];
    if (!leave || leave.status !== "pending") {
      const err = new Error("INVALID_LEAVE_STATE");
      err.code = "INVALID_LEAVE_STATE";
      throw err;
    }

    const approvalRes = await client.query(
      `
      SELECT id, approval_level, approver_user_id
      FROM leave_approvals
      WHERE leave_request_id = $1
        AND status = 'pending'
        AND deleted_at IS NULL
      ORDER BY approval_level ASC
      FOR UPDATE
      LIMIT 1
      `,
      [leaveId]
    );
    const approval = approvalRes.rows[0];
    if (!approval) {
      const err = new Error("INVALID_APPROVAL_ROW");
      err.code = "INVALID_APPROVAL_ROW";
      throw err;
    }
    if (approval.approver_user_id !== authUserId) {
      const err = new Error("APPROVER_FORBIDDEN");
      err.code = "APPROVER_FORBIDDEN";
      throw err;
    }

    if (decision === "rejected") {
      await client.query(
        `
        UPDATE leave_approvals
        SET status = 'rejected', decided_at = now()
        WHERE id = $1
          AND approver_user_id = $2
          AND status = 'pending'
        `,
        [approval.id, authUserId]
      );

      await client.query(
        `
        UPDATE leave_requests
        SET status = 'rejected', decided_by_user_id = $2, decided_at = now()
        WHERE id = $1
        `,
        [leaveId, authUserId]
      );

      await client.query(
        `
        UPDATE leave_approvals
        SET status = 'rejected', decided_at = now()
        WHERE leave_request_id = $1
          AND deleted_at IS NULL
          AND status = 'pending'
        `,
        [leaveId]
      );
    } else {
      await client.query(
        `
        UPDATE leave_approvals
        SET status = 'approved', decided_at = now()
        WHERE id = $1
          AND approver_user_id = $2
          AND status = 'pending'
        `,
        [approval.id, authUserId]
      );

      const pendingRes = await client.query(
        `
        SELECT COUNT(*)::int AS pending_count
        FROM leave_approvals
        WHERE leave_request_id = $1
          AND deleted_at IS NULL
          AND status = 'pending'
        `,
        [leaveId]
      );
      const pendingCount = Number(pendingRes.rows[0]?.pending_count ?? 0);
      if (pendingCount === 0) {
        await client.query(
          `
          UPDATE leave_requests
          SET status = 'approved', decided_by_user_id = $2, decided_at = now()
          WHERE id = $1
          `,
          [leaveId, authUserId]
        );
      }
    }

    await client.query("COMMIT");
    return { id: leaveId, decision };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function listHistory({ limit = 30, employeeId = null }) {
  const params = [limit];
  let employeeFilter = "";
  if (employeeId) {
    params.push(employeeId);
    employeeFilter = ` AND lr.employee_id = $${params.length}`;
  }

  const sql = `
    WITH base AS (
      SELECT
        lr.id,
        lr.employee_id,
        e.employee_code,
        e.first_name,
        e.last_name,
        lr.leave_type,
        lr.start_date,
        lr.end_date,
        lr.reason,
        lr.requested_days,
        lr.status,
        lr.created_at
      FROM leave_requests lr
      JOIN employees e
        ON e.id = lr.employee_id
       AND e.deleted_at IS NULL
      WHERE lr.deleted_at IS NULL
      ${employeeFilter}
      ORDER BY lr.start_date DESC
      LIMIT $1
    )
    SELECT
      base.*,
      (
        SELECT COALESCE(
          JSON_AGG(
            JSONB_BUILD_OBJECT(
              'step_order', la.approval_level,
              'approver_user_id', la.approver_user_id,
              'approver_name', CONCAT_WS(' ', ae.first_name, ae.last_name),
              'status', la.status
            )
            ORDER BY la.approval_level ASC
          ),
          '[]'::json
        )
        FROM leave_approvals la
        LEFT JOIN auth_users au
          ON au.id = la.approver_user_id
         AND au.deleted_at IS NULL
         AND au.is_active = true
        LEFT JOIN employees ae
          ON ae.id = au.employee_id
         AND ae.deleted_at IS NULL
        WHERE la.leave_request_id = base.id
          AND la.deleted_at IS NULL
      ) AS approvals,
      (
        SELECT COALESCE(
          JSON_AGG(
            JSONB_BUILD_OBJECT(
              'id', att.id,
              'file_kind', att.file_kind,
              'mime_type', att.mime_type,
              'original_filename', att.original_filename,
              'storage_path', att.storage_path,
              'size_bytes', att.size_bytes
            )
            ORDER BY att.created_at DESC
          ),
          '[]'::json
        )
        FROM leave_attachments att
        WHERE att.leave_request_id = base.id
          AND att.deleted_at IS NULL
      ) AS attachments
    FROM base
    ORDER BY base.start_date DESC
  `;
  const res = await pool.query(sql, params);
  return res.rows;
}

async function listNonPendingHistory({ limit = 30, divisionId = null, canViewAllDivisions = false }) {
  const params = [limit];
  let divisionFilter = "";

  if (!canViewAllDivisions) {
    if (!divisionId) {
      // Fail closed: if we can't determine the user's division, return no data.
      return [];
    }
    params.push(divisionId);
    divisionFilter = ` AND e.division_id = $${params.length}`;
  }

  const sql = `
    WITH base AS (
      SELECT
        lr.id,
        lr.employee_id,
        e.employee_code,
        e.first_name,
        e.last_name,
        lr.leave_type,
        lr.start_date,
        lr.end_date,
        lr.reason,
        lr.requested_days,
        lr.status,
        lr.created_at
      FROM leave_requests lr
      JOIN employees e
        ON e.id = lr.employee_id
       AND e.deleted_at IS NULL
      WHERE lr.deleted_at IS NULL
        AND lr.status <> 'pending'
      ${divisionFilter}
      ORDER BY lr.start_date DESC
      LIMIT $1
    )
    SELECT
      base.*,
      (
        SELECT COALESCE(
          JSON_AGG(
            JSONB_BUILD_OBJECT(
              'step_order', la.approval_level,
              'approver_user_id', la.approver_user_id,
              'approver_name', CONCAT_WS(' ', ae.first_name, ae.last_name),
              'status', la.status
            )
            ORDER BY la.approval_level ASC
          ),
          '[]'::json
        )
        FROM leave_approvals la
        LEFT JOIN auth_users au
          ON au.id = la.approver_user_id
         AND au.deleted_at IS NULL
         AND au.is_active = true
        LEFT JOIN employees ae
          ON ae.id = au.employee_id
         AND ae.deleted_at IS NULL
        WHERE la.leave_request_id = base.id
          AND la.deleted_at IS NULL
      ) AS approvals,
      (
        SELECT COALESCE(
          JSON_AGG(
            JSONB_BUILD_OBJECT(
              'id', att.id,
              'file_kind', att.file_kind,
              'mime_type', att.mime_type,
              'original_filename', att.original_filename,
              'storage_path', att.storage_path,
              'size_bytes', att.size_bytes
            )
            ORDER BY att.created_at DESC
          ),
          '[]'::json
        )
        FROM leave_attachments att
        WHERE att.leave_request_id = base.id
          AND att.deleted_at IS NULL
      ) AS attachments
    FROM base
    ORDER BY base.start_date DESC
  `;
  const res = await pool.query(sql, params);
  return res.rows;
}

async function listPendingApprovals({ authUserId, limit = 50 }) {
  const sql = `
    WITH queue AS (
      SELECT
        lr.id AS leave_request_id,
        lr.employee_id,
        e.employee_code,
        e.first_name,
        e.last_name,
        lr.leave_type,
        lr.start_date,
        lr.end_date,
        lr.status AS leave_status,
        la.approval_level AS step_order,
        la.status AS approval_status
      FROM leave_approvals la
      JOIN leave_requests lr
        ON lr.id = la.leave_request_id
       AND lr.deleted_at IS NULL
      JOIN employees e
        ON e.id = lr.employee_id
       AND e.deleted_at IS NULL
      WHERE la.approver_user_id = $1
        AND la.deleted_at IS NULL
        AND la.status = 'pending'
        AND lr.status = 'pending'
        AND la.approval_level = (
          SELECT MIN(x.approval_level)
          FROM leave_approvals x
          WHERE x.leave_request_id = la.leave_request_id
            AND x.deleted_at IS NULL
            AND x.status = 'pending'
        )
      ORDER BY lr.created_at DESC
      LIMIT $2
    )
    SELECT
      queue.*,
      (
        SELECT COALESCE(
          JSON_AGG(
            JSONB_BUILD_OBJECT(
              'step_order', la.approval_level,
              'approver_user_id', la.approver_user_id,
              'approver_name', CONCAT_WS(' ', ae.first_name, ae.last_name),
              'status', la.status
            )
            ORDER BY la.approval_level ASC
          ),
          '[]'::json
        )
        FROM leave_approvals la
        LEFT JOIN auth_users au
          ON au.id = la.approver_user_id
         AND au.deleted_at IS NULL
         AND au.is_active = true
        LEFT JOIN employees ae
          ON ae.id = au.employee_id
         AND ae.deleted_at IS NULL
        WHERE la.leave_request_id = queue.leave_request_id
          AND la.deleted_at IS NULL
      ) AS approvals,
      (
        SELECT COALESCE(
          JSON_AGG(
            JSONB_BUILD_OBJECT(
              'id', att.id,
              'file_kind', att.file_kind,
              'mime_type', att.mime_type,
              'original_filename', att.original_filename,
              'storage_path', att.storage_path,
              'size_bytes', att.size_bytes
            )
            ORDER BY att.created_at DESC
          ),
          '[]'::json
        )
        FROM leave_attachments att
        WHERE att.leave_request_id = queue.leave_request_id
          AND att.deleted_at IS NULL
      ) AS attachments
    FROM queue
    ORDER BY queue.leave_request_id DESC
  `;
  const res = await pool.query(sql, [authUserId, limit]);
  return res.rows;
}

async function getAttachmentWithLeaveOwner({ attachmentId }) {
  const sql = `
    SELECT
      la.id,
      la.file_kind,
      la.mime_type,
      la.original_filename,
      la.storage_path,
      la.size_bytes,
      lr.employee_id AS leave_employee_id
    FROM leave_attachments la
    JOIN leave_requests lr
      ON lr.id = la.leave_request_id
     AND lr.deleted_at IS NULL
    WHERE la.id = $1
      AND la.deleted_at IS NULL
    LIMIT 1
  `;
  const res = await pool.query(sql, [attachmentId]);
  return res.rows[0] || null;
}

async function getDashboardSummary({ authUserId }) {
  const [statusRes, upcomingRes, pendingRes] = await Promise.all([
    pool.query(
      `
      SELECT lr.status, COUNT(*)::int AS total
      FROM leave_requests lr
      WHERE lr.deleted_at IS NULL
      GROUP BY lr.status
      `
    ),
    pool.query(
      `
      SELECT
        lr.id,
        e.employee_code,
        e.first_name,
        e.last_name,
        lr.leave_type,
        lr.start_date,
        lr.end_date,
        lr.status
      FROM leave_requests lr
      JOIN employees e
        ON e.id = lr.employee_id
       AND e.deleted_at IS NULL
      WHERE lr.deleted_at IS NULL
        AND lr.start_date >= CURRENT_DATE
      ORDER BY lr.start_date ASC
      LIMIT 8
      `
    ),
    pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM leave_approvals la
      JOIN leave_requests lr
        ON lr.id = la.leave_request_id
       AND lr.deleted_at IS NULL
      WHERE la.approver_user_id = $1
        AND la.deleted_at IS NULL
        AND la.status = 'pending'
        AND la.approval_level = (
          SELECT MIN(x.approval_level)
          FROM leave_approvals x
          WHERE x.leave_request_id = la.leave_request_id
            AND x.deleted_at IS NULL
            AND x.status = 'pending'
        )
      `,
      [authUserId]
    ),
  ]);

  const employeeId = await resolveEmployeeIdForAuth({ authUserId });
  let myPendingCount = 0;
  if (employeeId) {
    const myPendingRes = await pool.query(
      `
      SELECT COUNT(*)::int AS total
      FROM leave_requests
      WHERE employee_id = $1
        AND deleted_at IS NULL
        AND status = 'pending'
      `,
      [employeeId]
    );
    myPendingCount = Number(myPendingRes.rows[0]?.total ?? 0);
  }

  const totals = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
  for (const row of statusRes.rows) {
    const key = String(row.status || "").toLowerCase();
    if (Object.prototype.hasOwnProperty.call(totals, key)) totals[key] = Number(row.total || 0);
  }

  return {
    totals,
    pending_approvals_count: Number(pendingRes.rows[0]?.total ?? 0),
    my_pending_requests_count: myPendingCount,
    upcoming: upcomingRes.rows,
  };
}

async function listApproverOptions() {
  const sql = `
    SELECT
      au.id AS user_id,
      au.email,
      au.role,
      e.employee_code,
      e.first_name,
      e.last_name
    FROM auth_users au
    LEFT JOIN employees e
      ON e.id = au.employee_id
     AND e.deleted_at IS NULL
    WHERE au.deleted_at IS NULL
      AND au.is_active = true
    ORDER BY COALESCE(e.first_name, ''), COALESCE(e.last_name, ''), au.email
  `;
  const res = await pool.query(sql);
  return res.rows;
}

async function listDivisions() {
  const res = await pool.query(
    `
    SELECT id, name
    FROM divisions
    WHERE deleted_at IS NULL
    ORDER BY name ASC
    `
  );
  return res.rows;
}

async function getActiveApprovalConfigByDivision({ divisionId }) {
  const sql = `
    SELECT ac.id, ac.division_id, ac.name, ac.is_active
    FROM approval_configs ac
    WHERE ac.division_id = $1
      AND ac.is_active = true
      AND ac.deleted_at IS NULL
    LIMIT 1
  `;
  const res = await pool.query(sql, [divisionId]);
  return res.rows[0] || null;
}

async function upsertApprovalConfigByDivision({ divisionId, name, steps }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const divisionRes = await client.query(
      `
      SELECT id
      FROM divisions
      WHERE id = $1
        AND deleted_at IS NULL
      LIMIT 1
      `,
      [divisionId]
    );
    if (!divisionRes.rows[0]?.id) {
      const err = new Error("INVALID_APPROVAL_CONFIG");
      err.code = "INVALID_APPROVAL_CONFIG";
      throw err;
    }

    const approverIds = steps.map((s) => s.approver_user_id);
    const approverRes = await client.query(
      `
      SELECT id
      FROM auth_users
      WHERE id = ANY($1::uuid[])
        AND deleted_at IS NULL
        AND is_active = true
      `,
      [approverIds]
    );
    if (approverRes.rows.length !== approverIds.length) {
      const err = new Error("INVALID_APPROVAL_CONFIG");
      err.code = "INVALID_APPROVAL_CONFIG";
      throw err;
    }

    await client.query(
      `
      UPDATE approval_configs
      SET is_active = false, updated_at = now()
      WHERE division_id = $1
        AND deleted_at IS NULL
      `,
      [divisionId]
    );

    const cfgRes = await client.query(
      `
      INSERT INTO approval_configs (division_id, name, is_active)
      VALUES ($1, $2, true)
      RETURNING id, division_id, name, is_active
      `,
      [divisionId, name]
    );
    const config = cfgRes.rows[0];

    for (const step of steps) {
      await client.query(
        `
        INSERT INTO approval_config_steps (approval_config_id, step_order, approver_user_id)
        VALUES ($1, $2, $3)
        `,
        [config.id, step.step_order, step.approver_user_id]
      );
    }

    await client.query("COMMIT");
    return getActiveApprovalConfigByDivision({ divisionId });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  applyLeave,
  cancelLeave,
  decideLeave,
  listHistory,
  listNonPendingHistory,
  listPendingApprovals,
  getAttachmentWithLeaveOwner,
  getDashboardSummary,
  listApproverOptions,
  listDivisions,
  getActiveApprovalConfigByDivision,
  upsertApprovalConfigByDivision,
};
