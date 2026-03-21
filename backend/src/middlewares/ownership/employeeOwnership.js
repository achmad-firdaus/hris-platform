const { AppError } = require("../../utils/errors");
const authRepository = require("../../modules/auth/repositories/authRepository");
const logger = require("../../utils/logger");

/**
 * Ensures employees can only access their own employee record.
 * Admin/manager/super_admin can access any employee.
 *
 * Usage example:
 *   router.get("/:id",
 *     authenticateAccessToken,
 *     validateParams,
 *     authorize([...]),
 *     ensureEmployeeSelfOnly,
 *     controller
 *   )
 */
async function ensureEmployeeSelfOnly(req, _res, next) {
  try {
    const permissions = Array.isArray(req.permissions) ? req.permissions : [];
    const hasGlobalRead = permissions.includes("*") || permissions.includes("employee.read");
    const hasSelfRead = permissions.includes("employee.read.self");

    if (hasGlobalRead) return next();
    if (!hasSelfRead) {
      return next(
        new AppError({
          message: "Access denied",
          statusCode: 403,
          error_code: "ACCESS_DENIED",
        })
      );
    }

    const paramEmployeeId = req.params.id;
    if (!paramEmployeeId) {
      return next(
        new AppError({
          message: "Access denied",
          statusCode: 403,
          error_code: "ACCESS_DENIED",
        })
      );
    }

    const authUserId = req.authUserId;
    const row = await authRepository.findEmployeeIdByAuthUserId({
      authUserId,
    });

    if (!row?.employee_id) {
      // No mapping found => treat as forbidden (do not leak existence).
      // This should never happen for valid tokens, but protects against data inconsistencies.
      logger.warn(
        { event: "employee_ownership_mismatch", authUserId, attemptedEmployeeId: paramEmployeeId },
        "Employee ownership mismatch (no employee_id mapping)"
      );
      return next(
        new AppError({
          message: "Access denied",
          statusCode: 403,
          error_code: "ACCESS_DENIED",
        })
      );
    }

    // Self-only: employee can access only their own employee_id.
    if (row.employee_id !== paramEmployeeId) {
      logger.warn(
        { event: "employee_ownership_mismatch", authUserId, attemptedEmployeeId: paramEmployeeId, actualEmployeeId: row.employee_id },
        "Employee ownership mismatch"
      );
      return next(
        new AppError({
          message: "Access denied",
          statusCode: 403,
          error_code: "ACCESS_DENIED",
          details: { attemptedEmployeeId: paramEmployeeId },
        })
      );
    }

    return next();
  } catch {
    logger.warn(
      { event: "employee_ownership_check_failed", authUserId: req.authUserId },
      "Employee ownership check failed"
    );
    return next(
      new AppError({
        message: "Access denied",
        statusCode: 403,
        error_code: "ACCESS_DENIED",
      })
    );
  }
}

module.exports = { ensureEmployeeSelfOnly };

