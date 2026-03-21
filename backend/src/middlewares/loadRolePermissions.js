const rbacRepository = require("../modules/rbac/repositories/rbacRepository");
const logger = require("../utils/logger");
const { AppError } = require("../utils/errors");

/**
 * Loads req.permissions (array of permission names) for the current user.
 * Requires req.roleId to be set by authenticateAccessToken.
 */
async function loadRolePermissions(req, _res, next) {
  try {
    const roleId = req.roleId || null;
    const routePath = req.originalUrl || req.path || null;

    if (!roleId) {
      return next(
        new AppError({
          message: "Invalid credentials",
          statusCode: 401,
          error_code: "INVALID_CREDENTIALS",
        })
      );
    }

    const role = await rbacRepository.getRoleById(roleId);
    if (!role || role.is_active !== true) {
      return next(
        new AppError({
          message: "Forbidden",
          statusCode: 403,
          error_code: "ROLE_NOT_ALLOWED",
        })
      );
    }

    req.role = role.name;
    req.permissions = await rbacRepository.getPermissionNamesByRoleId(roleId);
    req.permissionsLoadFailed = false;
    logger.info(
      {
        event: "rbac_permissions_loaded",
        routePath,
        authUserId: req.authUserId || null,
        roleId: req.roleId || null,
        roleName: req.role || null,
        permissions: req.permissions,
      },
      "RBAC permissions loaded for request"
    );

    return next();
  } catch (err) {
    req.permissionsLoadFailed = true;
    logger.error(
      {
        err,
        event: "load_role_permissions_failed",
        routePath: req.originalUrl || req.path || null,
        authUserId: req.authUserId || null,
        roleId: req.roleId || null,
      },
      "Failed to load role permissions"
    );
    req.permissions = [];
    return next();
  }
}

module.exports = { loadRolePermissions };
