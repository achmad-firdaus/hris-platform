const rbacRepository = require("../repositories/rbacRepository");
const { sendSuccess } = require("../../../utils/response");
const logger = require("../../../utils/logger");

/**
 * GET /api/menu
 * Returns menu items and permission names for the current user (from req.roleId).
 * Requires authenticateAccessToken + loadRolePermissions.
 */
async function getMenu(req, res, next) {
  try {
    const roleId = req.roleId || null;
    if (!roleId && req.role) {
      const resolvedId = await rbacRepository.getRoleIdByRoleName(req.role);
      if (resolvedId) req.roleId = resolvedId;
    }

    const rawMenu = await rbacRepository.getMenuForRole(req.roleId || null);
    // Legacy: "Users" was merged into Employees; hide if old DB rows remain.
    const menu = (rawMenu || []).filter((m) => m && m.path !== "/protected/users");
    const permissions = Array.isArray(req.permissions) ? req.permissions : [];

    const debug = process.env.RBAC_DEBUG === "true";
    if (debug) {
      logger.info(
        {
          event: "rbac_menu_resolved",
          authUserId: req.authUserId || null,
          roleId: req.roleId || null,
          role: req.role || null,
          permissions,
          menuItemCount: menu.length,
          menuPaths: menu.map((m) => m.path),
        },
        "RBAC menu resolved for user"
      );
    }

    return sendSuccess(res, { message: "OK", data: { menu, permissions } });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getMenu };
