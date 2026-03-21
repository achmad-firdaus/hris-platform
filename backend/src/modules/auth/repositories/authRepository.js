const { pool } = require("../../../config/db");

async function findAuthUsersByEmailAcrossTenants({ emailLower }) {
  const sql = `
    SELECT
      id,
      employee_id,
      email,
      password_hash,
      role,
      role_id,
      is_active,
      must_change_password
    FROM auth_users
    WHERE lower(email) = $1
      AND deleted_at IS NULL
    `;

  const result = await pool.query(sql, [emailLower]);
  return result.rows || [];
}

async function findAuthUserByEmail({ emailLower }) {
  const sql = `
    SELECT
      id,
      employee_id,
      email,
      password_hash,
      role,
      is_active
    FROM auth_users
    WHERE lower(email) = $1
      AND deleted_at IS NULL
    LIMIT 1
  `;
  const result = await pool.query(sql, [emailLower]);
  return result.rows[0] || null;
}

async function createAuthUser({ emailLower, passwordHash, role, roleId }) {
  const sql = `
    INSERT INTO auth_users (
      employee_id,
      email,
      password_hash,
      role,
      role_id,
      is_active
    )
    VALUES (NULL, $1, $2, $3, $4, true)
    RETURNING id, role, role_id, is_active
  `;

  const result = await pool.query(sql, [emailLower, passwordHash, role, roleId]);
  return result.rows[0];
}

async function revokeActiveRefreshTokensForUser({ authUserId }) {
  const sql = `
    UPDATE refresh_tokens
    SET revoked_at = now()
    WHERE auth_user_id = $1
      AND revoked_at IS NULL
      AND deleted_at IS NULL
  `;
  await pool.query(sql, [authUserId]);
}

async function insertRefreshToken({ authUserId, tokenHash, expiresAt }) {
  const sql = `
    INSERT INTO refresh_tokens (
      auth_user_id,
      token_hash,
      issued_at,
      expires_at,
      revoked_at,
      replaced_by_token_id
    )
    VALUES ($1, $2, now(), $3, NULL, NULL)
    RETURNING id
  `;

  const result = await pool.query(sql, [authUserId, tokenHash, expiresAt]);
  return result.rows[0].id;
}

async function findValidRefreshToken({ tokenHash }) {
  const sql = `
    SELECT
      rt.id AS refresh_token_id,
      rt.auth_user_id,
      au.role,
      rt.expires_at
    FROM refresh_tokens rt
    JOIN auth_users au
      ON au.id = rt.auth_user_id
     AND au.deleted_at IS NULL
     AND au.is_active = true
    WHERE rt.token_hash = $1
      AND rt.revoked_at IS NULL
      AND rt.deleted_at IS NULL
      AND rt.expires_at > now()
    LIMIT 1
  `;
  const result = await pool.query(sql, [tokenHash]);
  return result.rows[0] || null;
}

async function findValidRefreshTokenByTokenHash({ tokenHash }) {
  const sql = `
    SELECT
      rt.id AS refresh_token_id,
      rt.auth_user_id,
      au.role,
      au.role_id,
      au.must_change_password,
      rt.expires_at
    FROM refresh_tokens rt
    JOIN auth_users au
      ON au.id = rt.auth_user_id
     AND au.deleted_at IS NULL
     AND au.is_active = true
    WHERE rt.token_hash = $1
      AND rt.revoked_at IS NULL
      AND rt.deleted_at IS NULL
      AND rt.expires_at > now()
    LIMIT 1
  `;

  const result = await pool.query(sql, [tokenHash]);
  return result.rows[0] || null;
}

async function revokeRefreshTokenWithReplacement({
  refreshTokenId,
  replacedByTokenId,
}) {
  const sql = `
    UPDATE refresh_tokens
    SET revoked_at = now(),
        replaced_by_token_id = $2
    WHERE id = $1
      AND revoked_at IS NULL
      AND deleted_at IS NULL
  `;
  await pool.query(sql, [refreshTokenId, replacedByTokenId]);
}

async function findRefreshTokenByTokenHash({ tokenHash }) {
  const sql = `
    SELECT
      rt.id AS refresh_token_id,
      rt.auth_user_id
    FROM refresh_tokens rt
    WHERE rt.token_hash = $1
      AND rt.deleted_at IS NULL
    LIMIT 1
  `;
  const result = await pool.query(sql, [tokenHash]);
  return result.rows[0] || null;
}

async function revokeRefreshToken({ refreshTokenId }) {
  const sql = `
    UPDATE refresh_tokens
    SET revoked_at = now()
    WHERE id = $1
      AND revoked_at IS NULL
      AND deleted_at IS NULL
  `;
  await pool.query(sql, [refreshTokenId]);
}

async function findAuthUserRoleAndIdForRefresh({ tokenHash }) {
  const sql = `
    SELECT
      au.id AS auth_user_id,
      au.role
    FROM refresh_tokens rt
    JOIN auth_users au
      ON au.id = rt.auth_user_id
    WHERE rt.token_hash = $1
      AND rt.revoked_at IS NULL
      AND rt.deleted_at IS NULL
      AND rt.expires_at > now()
      AND au.deleted_at IS NULL
      AND au.is_active = true
    LIMIT 1
  `;
  const result = await pool.query(sql, [tokenHash]);
  return result.rows[0] || null;
}

async function findRefreshTokenId({ tokenHash }) {
  const sql = `
    SELECT
      rt.id AS refresh_token_id
    FROM refresh_tokens rt
    WHERE rt.token_hash = $1
      AND rt.deleted_at IS NULL
    LIMIT 1
  `;
  const result = await pool.query(sql, [tokenHash]);
  return result.rows[0] || null;
}

async function findEmployeeIdByAuthUserId({ authUserId }) {
  const sql = `
    SELECT employee_id
    FROM auth_users
    WHERE id = $1
      AND deleted_at IS NULL
    LIMIT 1
  `;
  const result = await pool.query(sql, [authUserId]);
  return result.rows[0] || null;
}

async function getAuthUserById({ authUserId }) {
  const sql = `
    SELECT id, employee_id, email, password_hash, role, role_id, is_active, must_change_password
    FROM auth_users
    WHERE id = $1
      AND deleted_at IS NULL
    LIMIT 1
  `;
  const result = await pool.query(sql, [authUserId]);
  return result.rows[0] || null;
}

async function updatePasswordByAuthUserId({ authUserId, passwordHash, mustChangePassword }) {
  const sql = `
    UPDATE auth_users
    SET
      password_hash = $2,
      must_change_password = $3,
      password_updated_at = now(),
      updated_at = now()
    WHERE id = $1
      AND deleted_at IS NULL
    RETURNING id, email, role, role_id, must_change_password
  `;
  const result = await pool.query(sql, [authUserId, passwordHash, mustChangePassword]);
  return result.rows[0] || null;
}

async function getAuthUserByEmployeeId({ employeeId }) {
  const sql = `
    SELECT id, employee_id, email, role, role_id, is_active, must_change_password
    FROM auth_users
    WHERE employee_id = $1
      AND deleted_at IS NULL
    LIMIT 1
  `;
  const result = await pool.query(sql, [employeeId]);
  return result.rows[0] || null;
}

async function createAuthUserForEmployee({
  employeeId,
  emailLower,
  passwordHash,
  role = "employee",
  roleId = null,
  mustChangePassword = true,
}) {
  const sql = `
    INSERT INTO auth_users (
      employee_id,
      email,
      password_hash,
      role,
      role_id,
      is_active,
      must_change_password,
      password_updated_at
    )
    VALUES ($1, $2, $3, $4, $5, true, $6, now())
    RETURNING id, employee_id, email, role, role_id, is_active, must_change_password
  `;
  const result = await pool.query(sql, [
    employeeId,
    emailLower,
    passwordHash,
    role,
    roleId,
    mustChangePassword,
  ]);
  return result.rows[0] || null;
}

async function deactivateAuthUserById({ authUserId }) {
  const sql = `
    UPDATE auth_users
    SET
      is_active = false,
      updated_at = now()
    WHERE id = $1
      AND deleted_at IS NULL
    RETURNING id
  `;
  const result = await pool.query(sql, [authUserId]);
  return result.rows[0] || null;
}

async function getPermissionNamesByAuthUserId({ authUserId }) {
  const sql = `
    SELECT DISTINCT p.name
    FROM auth_users au
    JOIN role_permissions rp
      ON rp.role_id = au.role_id
    JOIN permissions p
      ON p.id = rp.permission_id
    WHERE au.id = $1
      AND au.deleted_at IS NULL
      AND au.is_active = true
  `;
  const result = await pool.query(sql, [authUserId]);
  return (result.rows || []).map((r) => r.name);
}

module.exports = {
  findAuthUsersByEmailAcrossTenants,
  findAuthUserByEmail,
  createAuthUser,
  revokeActiveRefreshTokensForUser,
  insertRefreshToken,
  findValidRefreshToken,
  findValidRefreshTokenByTokenHash,
  revokeRefreshTokenWithReplacement,
  revokeRefreshToken,
  findAuthUserRoleAndIdForRefresh,
  findRefreshTokenId,
  findRefreshTokenByTokenHash,
  findEmployeeIdByAuthUserId,
  getAuthUserById,
  updatePasswordByAuthUserId,
  getAuthUserByEmployeeId,
  createAuthUserForEmployee,
  deactivateAuthUserById,
  getPermissionNamesByAuthUserId,
};

