const { pool } = require("../../../config/db");

const employeeSelectColumns = `
  e.id,
  e.employee_code,
  e.first_name,
  e.last_name,
  e.work_email,
  e.phone,
  e.position,
  e.department,
  e.division_id,
  e.hire_date,
  e.status,
  au.id AS auth_user_id,
  au.is_active AS user_is_active,
  au.role_id AS role_id,
  r.name AS role_name
`;

async function getEmployeeById({ id }) {
  const sql = `
    SELECT ${employeeSelectColumns}
    FROM employees e
    LEFT JOIN auth_users au
      ON au.employee_id = e.id
     AND au.deleted_at IS NULL
    LEFT JOIN roles r
      ON r.id = au.role_id
    WHERE e.id = $1
      AND e.deleted_at IS NULL
    LIMIT 1
  `;
  const result = await pool.query(sql, [id]);
  return result.rows[0] || null;
}

async function getEmployeeForAuthUser({ authUserId }) {
  const sql = `
    SELECT ${employeeSelectColumns}
    FROM employees e
    JOIN auth_users au
      ON au.employee_id = e.id
    LEFT JOIN roles r
      ON r.id = au.role_id
    WHERE au.id = $1
      AND au.deleted_at IS NULL
      AND au.is_active = true
      AND e.deleted_at IS NULL
    LIMIT 1
  `;

  const result = await pool.query(sql, [authUserId]);
  return result.rows[0] || null;
}

async function listEmployees({ limit, offset }) {
  const sql = `
    SELECT
      ${employeeSelectColumns}
    FROM employees e
    LEFT JOIN auth_users au
      ON au.employee_id = e.id
     AND au.deleted_at IS NULL
    LEFT JOIN roles r
      ON r.id = au.role_id
    WHERE e.deleted_at IS NULL
    ORDER BY e.employee_code ASC
    LIMIT $1 OFFSET $2
  `;
  const result = await pool.query(sql, [limit, offset]);
  return result.rows;
}

async function createEmployee({ employee }) {
  const sql = `
    INSERT INTO employees (
      employee_code,
      first_name,
      last_name,
      work_email,
      phone,
      position,
      department,
      division_id,
      hire_date,
      status
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    RETURNING
      id,
      employee_code,
      first_name,
      last_name,
      work_email,
      phone,
      position,
      department,
      division_id,
      hire_date,
      status
  `;

  const result = await pool.query(sql, [
    employee.employee_code,
    employee.first_name,
    employee.last_name,
    employee.email,
    employee.phone,
    employee.position,
    employee.department,
    employee.division_id,
    employee.join_date,
    employee.status,
  ]);
  return result.rows[0];
}

async function updateEmployee({ id, updates }) {
  const allowedKeys = [
    "employee_code",
    "first_name",
    "last_name",
    "phone",
    "position",
    "department",
    "division_id",
    "email",
    "join_date",
    "status",
  ];

  const fieldToColumn = {
    employee_code: "employee_code",
    first_name: "first_name",
    last_name: "last_name",
    phone: "phone",
    position: "position",
    department: "department",
    division_id: "division_id",
    email: "work_email",
    join_date: "hire_date",
    status: "status",
  };

  const keys = Object.keys(updates).filter((k) => allowedKeys.includes(k));
  if (keys.length === 0) return null;

  const setParts = [];
  const values = [];
  let placeholderIdx = 2;

  for (const key of keys) {
    const col = fieldToColumn[key];
    setParts.push(`${col} = $${placeholderIdx}`);
    values.push(updates[key]);
    placeholderIdx += 1;
  }

  const setClause = setParts.join(", ");

  const sql = `
    UPDATE employees e
    SET ${setClause}
    WHERE e.id = $1
      AND e.deleted_at IS NULL
    RETURNING
      id,
      employee_code,
      first_name,
      last_name,
      work_email,
      phone,
      position,
      department,
      division_id,
      hire_date,
      status
  `;
  const result = await pool.query(sql, [id, ...values]);
  return result.rows[0] || null;
}

async function softDeleteEmployee({ id }) {
  const sql = `
    UPDATE employees e
    SET deleted_at = now()
    WHERE e.id = $1
      AND e.deleted_at IS NULL
    RETURNING id
  `;
  const result = await pool.query(sql, [id]);
  return result.rows[0]?.id || null;
}

async function updateAuthUserRoleByEmployeeId({ employeeId, role, roleId }) {
  const sql = `
    UPDATE auth_users
    SET
      role = $2::user_role,
      role_id = $3,
      updated_at = now()
    WHERE employee_id = $1
      AND deleted_at IS NULL
    RETURNING id
  `;
  const result = await pool.query(sql, [employeeId, role, roleId]);
  return result.rows[0]?.id || null;
}

async function getAuthUserIdByEmployeeId({ employeeId }) {
  const res = await pool.query(
    `
      SELECT id
      FROM auth_users
      WHERE employee_id = $1
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [employeeId]
  );
  return res.rows[0]?.id || null;
}

module.exports = {
  getEmployeeById,
  getEmployeeForAuthUser,
  listEmployees,
  createEmployee,
  updateEmployee,
  softDeleteEmployee,
  updateAuthUserRoleByEmployeeId,
  getAuthUserIdByEmployeeId,
};

