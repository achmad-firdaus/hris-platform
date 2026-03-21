const { pool } = require("../../../config/db");

/**
 * Profile rows for the logged-in account (auth_users + employees join).
 * Used by GET/PATCH /api/employees/me.
 */
async function getMyProfile({ authUserId }) {
  const sql = `
    SELECT
      au.id AS auth_user_id,
      au.email,
      au.role,
      au.is_active,
      e.id AS employee_id,
      e.first_name,
      e.last_name
    FROM auth_users au
    LEFT JOIN employees e
      ON e.id = au.employee_id
     AND e.deleted_at IS NULL
    WHERE au.id = $1
      AND au.deleted_at IS NULL
    LIMIT 1
  `;
  const result = await pool.query(sql, [authUserId]);
  return result.rows[0] || null;
}

async function updateMyProfile({ authUserId, firstName, lastName, email }) {
  const profile = await getMyProfile({ authUserId });
  if (!profile) return null;

  await pool.query(
    `
      UPDATE auth_users
      SET email = $2, updated_at = now(), updated_by = $3
      WHERE id = $1 AND deleted_at IS NULL
    `,
    [authUserId, email, authUserId]
  );

  if (profile.employee_id) {
    await pool.query(
      `
        UPDATE employees
        SET first_name = $2, last_name = $3, work_email = $4
        WHERE id = $1 AND deleted_at IS NULL
      `,
      [profile.employee_id, firstName, lastName, email]
    );
  }

  return getMyProfile({ authUserId });
}

module.exports = {
  getMyProfile,
  updateMyProfile,
};
