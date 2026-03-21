const { AppError } = require("../../../utils/errors");
const logger = require("../../../utils/logger");
const employeeRepository = require("../repositories/employeeRepository");
const authProfileRepository = require("../repositories/authProfileRepository");
const authRepository = require("../../auth/repositories/authRepository");
const { pool } = require("../../../config/db");
const bcrypt = require("bcrypt");
const { generateTemporaryPassword, isStrongPassword } = require("../../../utils/passwordPolicy");
const rbacRepository = require("../../rbac/repositories/rbacRepository");
const { logAuditAsync } = require("../../../utils/auditLogger");

const SALT_ROUNDS = 12;

function mapDbEmployeeToApi(employee) {
  if (!employee) return null;
  return {
    id: employee.id,
    employee_code: employee.employee_code,
    email: employee.work_email,
    first_name: employee.first_name,
    last_name: employee.last_name,
    phone: employee.phone,
    position: employee.position,
    department: employee.department,
    division_id: employee.division_id,
    join_date: employee.hire_date, // API naming
    status: employee.status,
    auth_user_id: employee.auth_user_id ?? null,
    user_is_active: employee.user_is_active ?? null,
    role_id: employee.role_id ?? null,
    role_name: employee.role_name ?? null,
  };
}

function isDuplicateError(err) {
  // PostgreSQL unique violation
  return err && err.code === "23505";
}

async function assertDivisionExists({ divisionId }) {
  if (!divisionId) return;
  const res = await pool.query(
    `
      SELECT id
      FROM divisions
      WHERE id = $1
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [divisionId]
  );
  if (!res.rows[0]?.id) {
    throw new AppError({ message: "Invalid division", statusCode: 400, error_code: "INVALID_DIVISION" });
  }
}

async function listEmployees({ limit, offset }) {
  const employees = await employeeRepository.listEmployees({ limit, offset });
  return employees.map(mapDbEmployeeToApi);
}

async function getEmployeeById({ id }) {
  const employee = await employeeRepository.getEmployeeById({
    id,
  });

  if (!employee) {
    throw new AppError({
      message: "Not found",
      statusCode: 404,
      error_code: "EMPLOYEE_NOT_FOUND",
    });
  }

  return mapDbEmployeeToApi(employee);
}

async function getEmployeeForAuthUser({ authUserId }) {
  const employee = await employeeRepository.getEmployeeForAuthUser({
    authUserId,
  });

  if (!employee) {
    throw new AppError({
      message: "Not found",
      statusCode: 404,
      error_code: "EMPLOYEE_NOT_FOUND",
    });
  }

  return mapDbEmployeeToApi(employee);
}

function formatSessionProfile(row) {
  if (!row) return null;
  const first = row.first_name || "";
  const last = row.last_name || "";
  const name = [first, last].filter(Boolean).join(" ").trim() || row.email;
  return {
    auth_user_id: row.auth_user_id,
    email: row.email,
    role: row.role,
    first_name: first,
    last_name: last,
    name,
  };
}

async function getSessionProfile({ authUserId }) {
  const row = await authProfileRepository.getMyProfile({ authUserId });
  if (!row) {
    throw new AppError({ message: "Not found", statusCode: 404, error_code: "USER_NOT_FOUND" });
  }
  return formatSessionProfile(row);
}

async function updateMyProfile({ authUserId, payload }) {
  const { email, first_name, last_name } = payload || {};
  const row = await authProfileRepository.updateMyProfile({
    authUserId,
    firstName: first_name,
    lastName: last_name,
    email,
  });
  logAuditAsync({
    actorUserId: authUserId,
    action: "user_updated",
    entityType: "auth_user",
    entityId: authUserId,
    metadata: {},
    request: { ip: null, userAgent: null },
  });
  return formatSessionProfile(row);
}

async function assertTargetNotSystemUser({ targetUserId }) {
  const res = await pool.query(
    `
      SELECT r.name AS role_name
      FROM auth_users au
      JOIN roles r ON r.id = au.role_id
      WHERE au.id = $1
        AND au.deleted_at IS NULL
      LIMIT 1
    `,
    [targetUserId]
  );

  const roleName = res.rows[0]?.role_name;
  if (roleName === "super_admin") {
    throw new AppError({
      message: "System user cannot be modified",
      statusCode: 403,
      error_code: "SYSTEM_USER_PROTECTED",
    });
  }
}

async function resetPasswordByAdmin({
  actorUserId,
  targetUserId,
  newPassword,
  ip,
  userAgent,
  mustChangePassword = false,
}) {
  if (!isStrongPassword(newPassword)) {
    throw new AppError({
      message: "New password must be at least 8 chars and include uppercase, lowercase, and number",
      statusCode: 400,
      error_code: "WEAK_PASSWORD",
    });
  }

  await assertTargetNotSystemUser({ targetUserId });

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const targetRes = await client.query(
      `SELECT id, email FROM auth_users WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
      [targetUserId]
    );
    const target = targetRes.rows[0];
    if (!target) {
      throw new AppError({ message: "User not found", statusCode: 404, error_code: "USER_NOT_FOUND" });
    }

    await client.query(
      `
        UPDATE auth_users
        SET
          password_hash = $2,
          must_change_password = $3,
          password_updated_at = now(),
          updated_by = $4
        WHERE id = $1
          AND deleted_at IS NULL
      `,
      [targetUserId, passwordHash, mustChangePassword, actorUserId]
    );

    await client.query(
      `
        UPDATE refresh_tokens
        SET revoked_at = now()
        WHERE auth_user_id = $1
          AND revoked_at IS NULL
          AND deleted_at IS NULL
      `,
      [targetUserId]
    );

    await client.query("COMMIT");

    logAuditAsync({
      actorUserId,
      action: "password_reset",
      entityType: "auth_user",
      entityId: targetUserId,
      metadata: {},
      request: { ip, userAgent: userAgent || null },
    });

    return { email: target.email };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function resetPasswordForEmployee({ employeeId, actorUserId, newPassword, ip, userAgent }) {
  const targetUserId = await employeeRepository.getAuthUserIdByEmployeeId({ employeeId });
  if (!targetUserId) {
    throw new AppError({ message: "Not found", statusCode: 404, error_code: "EMPLOYEE_NOT_FOUND" });
  }

  let effectivePassword = typeof newPassword === "string" && newPassword.trim() ? newPassword.trim() : null;
  let temporaryPassword = null;
  if (!effectivePassword) {
    temporaryPassword = generateTemporaryPassword();
    effectivePassword = temporaryPassword;
  }

  const result = await resetPasswordByAdmin({
    actorUserId,
    targetUserId,
    newPassword: effectivePassword,
    ip,
    userAgent,
    mustChangePassword: Boolean(temporaryPassword),
  });

  if (temporaryPassword) {
    return { ...result, temporary_password: temporaryPassword };
  }
  return result;
}

async function deactivateEmployeeAccount({ employeeId, actorUserId, ip }) {
  const targetUserId = await employeeRepository.getAuthUserIdByEmployeeId({ employeeId });
  if (!targetUserId) {
    throw new AppError({ message: "Not found", statusCode: 404, error_code: "EMPLOYEE_NOT_FOUND" });
  }

  const target = await authRepository.getAuthUserById({ authUserId: targetUserId });
  if (!target) {
    throw new AppError({ message: "Not found", statusCode: 404, error_code: "USER_NOT_FOUND" });
  }
  const targetPermissions = await authRepository.getPermissionNamesByAuthUserId({ authUserId: targetUserId });
  if (targetPermissions.includes("*")) {
    throw new AppError({
      message: "System user cannot be deactivated",
      statusCode: 403,
      error_code: "SYSTEM_USER_PROTECTED",
    });
  }

  const row = await authRepository.deactivateAuthUserById({ authUserId: targetUserId });
  if (!row) {
    throw new AppError({ message: "Not found", statusCode: 404, error_code: "USER_NOT_FOUND" });
  }
  await authRepository.revokeActiveRefreshTokensForUser({ authUserId: targetUserId });
  logAuditAsync({
    actorUserId,
    action: "user_deactivated",
    entityType: "auth_user",
    entityId: targetUserId,
    metadata: { employee_id: employeeId },
    request: { ip, userAgent: null },
  });
}

async function createEmployee({ employee, actorUserId, ip, userAgent }) {
  try {
    if (!employee.role_id) {
      throw new AppError({
        message: "role_id is required",
        statusCode: 400,
        error_code: "ROLE_ID_REQUIRED",
      });
    }

    const selectedRole = await rbacRepository.getRoleById(employee.role_id);
    if (!selectedRole) {
      throw new AppError({
        message: "Invalid role_id",
        statusCode: 400,
        error_code: "INVALID_ROLE_ID",
      });
    }
    await assertDivisionExists({ divisionId: employee.division_id });

    const client = await pool.connect();
    let created;
    let createdAuthUser;
    let temporaryPassword;
    try {
      await client.query("BEGIN");
      const createdResult = await client.query(
        `
          INSERT INTO employees (
            employee_code, first_name, last_name, work_email, phone, position, department, division_id, hire_date, status
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
          RETURNING id, employee_code, first_name, last_name, work_email, phone, position, department, division_id, hire_date, status
        `,
        [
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
        ]
      );
      created = createdResult.rows[0];

      temporaryPassword = generateTemporaryPassword();
      const passwordHash = await bcrypt.hash(temporaryPassword, SALT_ROUNDS);
      const authResult = await client.query(
        `
          INSERT INTO auth_users (
            employee_id, email, password_hash, role, role_id, is_active, must_change_password, password_updated_at
          )
          VALUES ($1,$2,$3,$4,$5,true,true,now())
          RETURNING id, email
        `,
        [created.id, employee.email, passwordHash, selectedRole.name, selectedRole.id]
      );
      createdAuthUser = authResult.rows[0];
      created.role_id = selectedRole.id;
      created.role_name = selectedRole.name;
      await client.query("COMMIT");
    } catch (txErr) {
      await client.query("ROLLBACK");
      throw txErr;
    } finally {
      client.release();
    }

    logger.info({ event: "employee_created", employeeId: created.id }, "Employee created");
    logAuditAsync({
      actorUserId: actorUserId || null,
      action: "user_created",
      entityType: "auth_user",
      entityId: createdAuthUser.id,
      metadata: { employee_id: created.id },
      request: { ip: ip || null, userAgent: userAgent || null },
    });
    return {
      employee: mapDbEmployeeToApi(created),
      credentials: {
        email: createdAuthUser.email,
        temporary_password: temporaryPassword,
      },
    };
  } catch (err) {
    if (isDuplicateError(err)) {
      throw new AppError({ message: "Duplicate employee", statusCode: 409, error_code: "DUPLICATE_EMPLOYEE" });
    }
    throw err;
  }
}

async function updateEmployee({ id, updates }) {
  try {
    const { role_id: roleId, ...employeeUpdates } = updates;
    if (Object.prototype.hasOwnProperty.call(employeeUpdates, "division_id")) {
      await assertDivisionExists({ divisionId: employeeUpdates.division_id });
    }

    if (roleId) {
      const selectedRole = await rbacRepository.getRoleById(roleId);
      if (!selectedRole) {
        throw new AppError({
          message: "Invalid role_id",
          statusCode: 400,
          error_code: "INVALID_ROLE_ID",
        });
      }
      const changed = await employeeRepository.updateAuthUserRoleByEmployeeId({
        employeeId: id,
        role: selectedRole.name,
        roleId: selectedRole.id,
      });
      if (!changed) {
        throw new AppError({
          message: "User not found for employee",
          statusCode: 404,
          error_code: "AUTH_USER_NOT_FOUND",
        });
      }
    }

    let updated = null;
    if (Object.keys(employeeUpdates).length > 0) {
      updated = await employeeRepository.updateEmployee({
        id,
        updates: employeeUpdates,
      });
      if (!updated) {
        throw new AppError({ message: "Not found", statusCode: 404, error_code: "EMPLOYEE_NOT_FOUND" });
      }
    } else {
      updated = await employeeRepository.getEmployeeById({ id });
      if (!updated) {
        throw new AppError({ message: "Not found", statusCode: 404, error_code: "EMPLOYEE_NOT_FOUND" });
      }
    }

    logger.info({ event: "employee_updated", employeeId: id }, "Employee updated");
    return mapDbEmployeeToApi(updated);
  } catch (err) {
    if (isDuplicateError(err)) {
      throw new AppError({ message: "Duplicate employee", statusCode: 409, error_code: "DUPLICATE_EMPLOYEE" });
    }
    throw err;
  }
}

async function softDeleteEmployee({ id: employeeId, actorUserId, ip, userAgent }) {
  const authUserId = await employeeRepository.getAuthUserIdByEmployeeId({ employeeId });
  if (!authUserId) {
    throw new AppError({ message: "Not found", statusCode: 404, error_code: "EMPLOYEE_NOT_FOUND" });
  }

  await assertTargetNotSystemUser({ targetUserId: authUserId });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await client.query(
      `
        UPDATE refresh_tokens
        SET revoked_at = now()
        WHERE auth_user_id = $1
          AND revoked_at IS NULL
          AND deleted_at IS NULL
      `,
      [authUserId]
    );

    await client.query(
      `
        UPDATE employees
        SET deleted_at = now(),
            updated_at = now()
        WHERE id = $1
          AND deleted_at IS NULL
      `,
      [employeeId]
    );

    const res = await client.query(
      `
        UPDATE auth_users
        SET deleted_at = now(),
            is_active = false,
            updated_by = $2
        WHERE id = $1
          AND deleted_at IS NULL
        RETURNING id
      `,
      [authUserId, actorUserId]
    );

    if (!res.rows[0]?.id) {
      throw new AppError({ message: "Not found", statusCode: 404, error_code: "EMPLOYEE_NOT_FOUND" });
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  logger.info({ event: "employee_deleted", employeeId }, "Employee and auth account soft-deleted");
  logAuditAsync({
    actorUserId,
    action: "user_deleted",
    entityType: "auth_user",
    entityId: authUserId,
    metadata: { employee_id: employeeId },
    request: { ip: ip || null, userAgent: userAgent || null },
  });

  return { id: employeeId };
}

module.exports = {
  listEmployees,
  getEmployeeById,
  getEmployeeForAuthUser,
  getSessionProfile,
  updateMyProfile,
  resetPasswordForEmployee,
  deactivateEmployeeAccount,
  createEmployee,
  updateEmployee,
  softDeleteEmployee,
};

