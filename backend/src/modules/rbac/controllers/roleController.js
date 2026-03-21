const { sendSuccess } = require("../../../utils/response");
const { AppError } = require("../../../utils/errors");
const rbacRepository = require("../repositories/rbacRepository");

async function listRbacMeta(_req, res, next) {
  try {
    const [roles, permissions, menus] = await Promise.all([
      rbacRepository.listRoles(),
      rbacRepository.listPermissions(),
      rbacRepository.listMenuItems(),
    ]);

    const rolesWithAssignments = await Promise.all(
      roles.map(async (role) => {
        const [permission_ids, menu_ids] = await Promise.all([
          rbacRepository.getRolePermissionIds(role.id),
          rbacRepository.getRoleMenuIds(role.id),
        ]);
        return { ...role, permission_ids, menu_ids };
      })
    );

    return sendSuccess(res, {
      message: "RBAC metadata retrieved",
      data: { roles: rolesWithAssignments, permissions, menus },
    });
  } catch (err) {
    return next(err);
  }
}

async function createRole(req, res, next) {
  try {
    const { name, description, is_active } = req.body || {};
    if (!name || typeof name !== "string") {
      throw new AppError({ message: "Invalid role name", statusCode: 400, error_code: "INVALID_ROLE_NAME" });
    }

    const created = await rbacRepository.createRole({
      name: name.trim().toLowerCase(),
      description: description ?? null,
      isActive: typeof is_active === "boolean" ? is_active : true,
    });

    return sendSuccess(res, { message: "Role created", data: { role: created } });
  } catch (err) {
    return next(err);
  }
}

async function updateRole(req, res, next) {
  try {
    const roleId = req.params.id;
    const { name, description, is_active } = req.body || {};
    const existingRole = await rbacRepository.getRoleById(roleId);
    if (!existingRole) {
      throw new AppError({ message: "Role not found", statusCode: 404, error_code: "ROLE_NOT_FOUND" });
    }
    const hasWildcardPermission = await rbacRepository.roleHasPermission({
      roleId,
      permissionName: "*",
    });
    if (hasWildcardPermission && is_active === false) {
      throw new AppError({
        message: "System role cannot be deactivated",
        statusCode: 403,
        error_code: "SYSTEM_ROLE_PROTECTED",
      });
    }

    const updated = await rbacRepository.updateRole({
      roleId,
      name: typeof name === "string" ? name.trim().toLowerCase() : undefined,
      description: description ?? undefined,
      isActive: typeof is_active === "boolean" ? is_active : undefined,
    });

    if (!updated) throw new AppError({ message: "Role not found", statusCode: 404, error_code: "ROLE_NOT_FOUND" });

    return sendSuccess(res, { message: "Role updated", data: { role: updated } });
  } catch (err) {
    return next(err);
  }
}

async function replaceRolePermissions(req, res, next) {
  try {
    const roleId = req.params.id;
    const permissionIds = Array.isArray(req.body?.permission_ids) ? req.body.permission_ids : [];
    await rbacRepository.replaceRolePermissions({ roleId, permissionIds });
    return sendSuccess(res, { message: "Role permissions updated" });
  } catch (err) {
    return next(err);
  }
}

async function replaceRoleMenus(req, res, next) {
  try {
    const roleId = req.params.id;
    const menuIds = Array.isArray(req.body?.menu_ids) ? req.body.menu_ids : [];
    await rbacRepository.replaceRoleMenus({ roleId, menuIds });
    return sendSuccess(res, { message: "Role menu access updated" });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listRbacMeta,
  createRole,
  updateRole,
  replaceRolePermissions,
  replaceRoleMenus,
};

