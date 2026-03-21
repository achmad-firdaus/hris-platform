const { AppError } = require("../utils/errors");
const logger = require("../utils/logger");
const { logAuditAsync } = require("../utils/auditLogger");

/**
 * authorizePermission(permissionName)
 * - Requires req.permissions to be set (e.g. by authenticateAccessToken + loadRolePermissions).
 * - Rejects with 403 if the user's role does not have the given permission.
 * - Permission '*' grants all permissions.
 */
function authorizePermission(permissionName) {
  return function authorizePermissionMiddleware(req, _res, next) {
    const routePath = req.originalUrl || req.path || null;
    if (!req.authUserId) {
      return next(
        new AppError({
          message: "Unauthorized",
          statusCode: 401,
          error_code: "UNAUTHORIZED",
        })
      );
    }

    const permissions = Array.isArray(req.permissions) ? req.permissions : [];
    if (req.permissionsLoadFailed) {
      logger.error(
        {
          event: "rbac_permission_load_failed_fallback",
          routePath,
          authUserId: req.authUserId || null,
          roleId: req.roleId || null,
          requestedPermission: permissionName,
          permissions,
        },
        "Permission loading failed; denying access with 403 fallback"
      );
      return next(
        new AppError({
          message: "Access denied",
          statusCode: 403,
          error_code: "ACCESS_DENIED",
        })
      );
    }
    const allowed =
      permissions.includes("*") || permissions.includes(permissionName);

    logger.info(
      {
        event: "rbac_authorize_permission_check",
        routePath,
        authUserId: req.authUserId,
        roleId: req.roleId || null,
        role: req.role || null,
        requestedPermission: permissionName,
        permissions,
        allowed,
      },
      "RBAC permission check"
    );

    if (!allowed) {
      logger.warn(
        {
          event: "rbac_permission_denied",
          authUserId: req.authUserId,
          permission: permissionName,
        },
        "Forbidden: missing permission"
      );

      logAuditAsync({
        actorUserId: req.authUserId,
        action: "authorization_denied",
        entityType: "rbac",
        entityId: null,
        metadata: { permission: permissionName },
        request: { ip: req.ip, userAgent: req.get?.("user-agent") },
      });

      return next(
        new AppError({
          message: "Access denied",
          statusCode: 403,
          error_code: "ACCESS_DENIED",
        })
      );
    }

    return next();
  };
}

function authorizeAnyPermission(permissionNames = []) {
  return function authorizeAnyPermissionMiddleware(req, _res, next) {
    const routePath = req.originalUrl || req.path || null;
    if (!req.authUserId) {
      return next(
        new AppError({
          message: "Unauthorized",
          statusCode: 401,
          error_code: "UNAUTHORIZED",
        })
      );
    }

    const permissions = Array.isArray(req.permissions) ? req.permissions : [];
    if (req.permissionsLoadFailed) {
      logger.error(
        {
          event: "rbac_permission_load_failed_fallback_any",
          routePath,
          authUserId: req.authUserId || null,
          roleId: req.roleId || null,
          permissionsRequested: permissionNames,
          permissions,
        },
        "Permission loading failed; denying access with 403 fallback"
      );
      return next(
        new AppError({
          message: "Access denied",
          statusCode: 403,
          error_code: "ACCESS_DENIED",
        })
      );
    }
    const allowed =
      permissions.includes("*") ||
      permissionNames.some((permissionName) => permissions.includes(permissionName));

    logger.info(
      {
        event: "rbac_authorize_any_permission_check",
        routePath,
        authUserId: req.authUserId,
        roleId: req.roleId || null,
        role: req.role || null,
        requestedPermissions: permissionNames,
        permissions,
        allowed,
      },
      "RBAC any-permission check"
    );

    if (!allowed) {
      logger.warn(
        {
          event: "rbac_permission_denied_any",
          authUserId: req.authUserId,
          permissionsRequested: permissionNames,
        },
        "Forbidden: missing required permission set"
      );

      return next(
        new AppError({
          message: "Access denied",
          statusCode: 403,
          error_code: "ACCESS_DENIED",
        })
      );
    }

    return next();
  };
}

module.exports = { authorizePermission, authorizeAnyPermission };
