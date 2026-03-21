const { pool } = require("../../../config/db");

function buildDateFilter({ month, year, params, withPrefix = "lr" }) {
  const conditions = [];
  if (year) {
    params.push(year);
    conditions.push(`EXTRACT(YEAR FROM ${withPrefix}.start_date) = $${params.length}`);
  }
  if (month) {
    params.push(month);
    conditions.push(`EXTRACT(MONTH FROM ${withPrefix}.start_date) = $${params.length}`);
  }
  return conditions.length ? ` AND ${conditions.join(" AND ")}` : "";
}

async function getLeaveList({ employeeId, month, year, page, limit }) {
  const params = [];
  let where = "WHERE lr.deleted_at IS NULL";

  if (employeeId) {
    params.push(employeeId);
    where += ` AND lr.employee_id = $${params.length}`;
  }
  where += buildDateFilter({ month, year, params, withPrefix: "lr" });

  const offset = (page - 1) * limit;
  params.push(limit);
  const limitParam = params.length;
  params.push(offset);
  const offsetParam = params.length;

  const listSql = `
    WITH filtered_leaves AS (
      SELECT
        lr.id,
        lr.employee_id,
        e.first_name,
        e.last_name,
        d.name AS division_name,
        lr.leave_type,
        lr.reason,
        lr.start_date,
        lr.end_date,
        lr.status
      FROM leave_requests lr
      JOIN employees e
        ON e.id = lr.employee_id
       AND e.deleted_at IS NULL
      LEFT JOIN divisions d
        ON d.id = e.division_id
       AND d.deleted_at IS NULL
      ${where}
      ORDER BY lr.start_date DESC, lr.created_at DESC
      LIMIT $${limitParam}
      OFFSET $${offsetParam}
    )
    SELECT
      fl.id,
      fl.first_name,
      fl.last_name,
      fl.division_name,
      fl.leave_type,
      fl.reason,
      fl.start_date,
      fl.end_date,
      fl.status,
      COALESCE(
        JSON_AGG(
          JSONB_BUILD_OBJECT(
            'step_order', la.approval_level,
            'approver_user_id', la.approver_user_id,
            'approver_name', CONCAT_WS(' ', ae.first_name, ae.last_name),
            'status', la.status
          )
          ORDER BY la.approval_level ASC
        ) FILTER (WHERE la.id IS NOT NULL),
        '[]'::json
      ) AS approvals
    FROM filtered_leaves fl
    LEFT JOIN leave_approvals la
      ON la.leave_request_id = fl.id
     AND la.deleted_at IS NULL
    LEFT JOIN auth_users au
      ON au.id = la.approver_user_id
     AND au.deleted_at IS NULL
     AND au.is_active = true
    LEFT JOIN employees ae
      ON ae.id = au.employee_id
     AND ae.deleted_at IS NULL
    GROUP BY
      fl.id,
      fl.first_name,
      fl.last_name,
      fl.division_name,
      fl.leave_type,
      fl.reason,
      fl.start_date,
      fl.end_date,
      fl.status
  `;

  const countSql = `
    SELECT COUNT(*)::int AS total
    FROM leave_requests lr
    ${where}
  `;

  const [listRes, countRes] = await Promise.all([pool.query(listSql, params), pool.query(countSql, params.slice(0, -2))]);
  return {
    records: listRes.rows,
    total: Number(countRes.rows[0]?.total || 0),
  };
}

async function getStatusSummaryByEmployeeDivision({ employeeId, month, year }) {
  const params = [];
  let where = "WHERE lr.deleted_at IS NULL";
  if (employeeId) {
    params.push(employeeId);
    where += ` AND lr.employee_id = $${params.length}`;
  }
  where += buildDateFilter({ month, year, params, withPrefix: "lr" });

  const sql = `
    SELECT
      e.id AS employee_id,
      e.first_name,
      e.last_name,
      d.name AS division_name,
      COUNT(*) FILTER (WHERE lr.status = 'approved')::int AS approved_count,
      COUNT(*) FILTER (WHERE lr.status = 'rejected')::int AS rejected_count,
      COUNT(*) FILTER (WHERE lr.status = 'pending')::int AS pending_count
    FROM leave_requests lr
    JOIN employees e
      ON e.id = lr.employee_id
     AND e.deleted_at IS NULL
    LEFT JOIN divisions d
      ON d.id = e.division_id
     AND d.deleted_at IS NULL
    ${where}
    GROUP BY e.id, e.first_name, e.last_name, d.name
    ORDER BY (COUNT(*)) DESC, e.first_name ASC
  `;
  const res = await pool.query(sql, params);
  return res.rows;
}

async function getLeaveGrowthByMonth({ employeeId, year }) {
  const params = [];
  let where = "WHERE lr.deleted_at IS NULL";
  if (employeeId) {
    params.push(employeeId);
    where += ` AND lr.employee_id = $${params.length}`;
  }
  if (year) {
    params.push(year);
    where += ` AND EXTRACT(YEAR FROM lr.start_date) = $${params.length}`;
  }

  const sql = `
    SELECT
      DATE_TRUNC('month', lr.start_date)::date AS month_start,
      COUNT(*)::int AS total_leave_requests,
      COUNT(DISTINCT lr.employee_id)::int AS employees_with_leave
    FROM leave_requests lr
    ${where}
    GROUP BY DATE_TRUNC('month', lr.start_date)
    ORDER BY month_start ASC
  `;
  const res = await pool.query(sql, params);
  return res.rows;
}

async function getDivisionOverview({ employeeId }) {
  const params = [];
  let employeeFilter = "";
  if (employeeId) {
    params.push(employeeId);
    employeeFilter = ` AND e.id = $${params.length}`;
  }

  const sql = `
    SELECT
      d.id AS division_id,
      d.name AS division_name,
      COALESCE(
        JSON_AGG(
          DISTINCT JSONB_BUILD_OBJECT(
            'employee_id', e.id,
            'employee_name', CONCAT_WS(' ', e.first_name, e.last_name)
          )
        ) FILTER (WHERE e.id IS NOT NULL),
        '[]'::json
      ) AS employees,
      COUNT(DISTINCT e.id)::int AS total_employees,
      COALESCE(
        JSON_AGG(
          DISTINCT JSONB_BUILD_OBJECT(
            'user_id', au.id,
            'name', CONCAT_WS(' ', ae.first_name, ae.last_name),
            'role', au.role
          )
        ) FILTER (WHERE au.id IS NOT NULL),
        '[]'::json
      ) AS approval_responsibles
    FROM divisions d
    LEFT JOIN employees e
      ON e.division_id = d.id
     AND e.deleted_at IS NULL
    LEFT JOIN approval_configs ac
      ON ac.division_id = d.id
     AND ac.is_active = true
     AND ac.deleted_at IS NULL
    LEFT JOIN approval_config_steps acs
      ON acs.approval_config_id = ac.id
     AND acs.deleted_at IS NULL
    LEFT JOIN auth_users au
      ON au.id = acs.approver_user_id
     AND au.deleted_at IS NULL
     AND au.is_active = true
    LEFT JOIN employees ae
      ON ae.id = au.employee_id
     AND ae.deleted_at IS NULL
    WHERE d.deleted_at IS NULL
    ${employeeFilter}
    GROUP BY d.id, d.name
    ORDER BY d.name ASC
  `;
  const res = await pool.query(sql, params);
  return res.rows;
}

async function getInsights({ employeeId, month, year }) {
  const params = [];
  let where = "WHERE lr.deleted_at IS NULL";
  if (employeeId) {
    params.push(employeeId);
    where += ` AND lr.employee_id = $${params.length}`;
  }
  where += buildDateFilter({ month, year, params, withPrefix: "lr" });

  const topEmployeesSql = `
    SELECT
      CONCAT_WS(' ', e.first_name, e.last_name) AS employee_name,
      COUNT(*)::int AS total_leave
    FROM leave_requests lr
    JOIN employees e
      ON e.id = lr.employee_id
     AND e.deleted_at IS NULL
    ${where}
    GROUP BY e.id, e.first_name, e.last_name
    ORDER BY total_leave DESC, employee_name ASC
    LIMIT 5
  `;

  const highestDivisionSql = `
    SELECT
      d.name AS division_name,
      COUNT(*)::int AS total_leave
    FROM leave_requests lr
    JOIN employees e
      ON e.id = lr.employee_id
     AND e.deleted_at IS NULL
    LEFT JOIN divisions d
      ON d.id = e.division_id
     AND d.deleted_at IS NULL
    ${where}
    GROUP BY d.id, d.name
    ORDER BY total_leave DESC, division_name ASC
    LIMIT 1
  `;

  const avgSql = `
    SELECT COALESCE(AVG(req_per_employee.total), 0)::numeric(10,2) AS avg_leave
    FROM (
      SELECT lr.employee_id, COUNT(*)::numeric AS total
      FROM leave_requests lr
      ${where}
      GROUP BY lr.employee_id
    ) req_per_employee
  `;

  const monthlyTrendSql = `
    SELECT
      TO_CHAR(DATE_TRUNC('month', lr.start_date), 'YYYY-MM') AS month_key,
      COUNT(*)::int AS total_leave
    FROM leave_requests lr
    ${where}
    GROUP BY DATE_TRUNC('month', lr.start_date)
    ORDER BY month_key ASC
  `;

  const [topEmployees, highestDivision, avgLeave, monthlyTrend] = await Promise.all([
    pool.query(topEmployeesSql, params),
    pool.query(highestDivisionSql, params),
    pool.query(avgSql, params),
    pool.query(monthlyTrendSql, params),
  ]);

  return {
    topEmployees: topEmployees.rows,
    highestDivision: highestDivision.rows[0] || null,
    averageLeavePerEmployee: Number(avgLeave.rows[0]?.avg_leave || 0),
    monthlyTrend: monthlyTrend.rows,
  };
}

async function getCalendarEvents({ employeeId, month, year }) {
  const params = [];
  let where = "WHERE lr.deleted_at IS NULL";
  if (employeeId) {
    params.push(employeeId);
    where += ` AND lr.employee_id = $${params.length}`;
  }

  if (year && month) {
    const monthStart = new Date(Date.UTC(year, month - 1, 1));
    const monthEnd = new Date(Date.UTC(year, month, 0));
    params.push(monthStart.toISOString().slice(0, 10));
    const monthStartParam = params.length;
    params.push(monthEnd.toISOString().slice(0, 10));
    const monthEndParam = params.length;
    // Include requests that overlap the displayed month, not only those that start in month.
    where += ` AND lr.start_date <= $${monthEndParam} AND lr.end_date >= $${monthStartParam}`;
  } else {
    where += buildDateFilter({ month, year, params, withPrefix: "lr" });
  }

  const sql = `
    SELECT
      lr.id,
      CONCAT_WS(' ', e.first_name, e.last_name) AS employee_name,
      lr.leave_type,
      lr.reason,
      lr.status,
      lr.start_date,
      lr.end_date
    FROM leave_requests lr
    JOIN employees e
      ON e.id = lr.employee_id
     AND e.deleted_at IS NULL
    ${where}
    ORDER BY lr.start_date ASC
  `;
  const res = await pool.query(sql, params);
  return res.rows;
}

module.exports = {
  getLeaveList,
  getStatusSummaryByEmployeeDivision,
  getLeaveGrowthByMonth,
  getDivisionOverview,
  getInsights,
  getCalendarEvents,
};
