const { pool } = require("../../../config/db");

async function getPermissionNamesByRoleId(roleId) {
  if (!roleId) return [];
  const sql = `
    SELECT p.name
    FROM role_permissions rp
    JOIN permissions p ON p.id = rp.permission_id
    WHERE rp.role_id = $1
  `;
  const result = await pool.query(sql, [roleId]);
  return (result.rows || []).map((r) => r.name);
}

async function getPermissionNamesByRoleName(roleName) {
  if (!roleName) return [];
  const sql = `
    SELECT p.name
    FROM roles r
    JOIN role_permissions rp ON rp.role_id = r.id
    JOIN permissions p ON p.id = rp.permission_id
    WHERE r.name = $1
  `;
  const result = await pool.query(sql, [roleName]);
  return (result.rows || []).map((r) => r.name);
}

async function getMenuForRole(roleId) {
  if (!roleId) return [];
  const sql = `
    SELECT DISTINCT m.id, m.name, m.path, m.icon, m.parent_id, m.order_index
    FROM role_permissions rp
    JOIN menu_permissions mp ON mp.permission_id = rp.permission_id
    JOIN menu_items m ON m.id = mp.menu_id
    WHERE rp.role_id = $1
    ORDER BY m.order_index ASC, m.name ASC
  `;
  const result = await pool.query(sql, [roleId]);
  return result.rows || [];
}

async function listRoles() {
  const sql = `
    SELECT id, name, description, is_active, created_at, updated_at
    FROM roles
    ORDER BY name ASC
  `;
  const result = await pool.query(sql);
  return result.rows || [];
}

async function listActiveRoles() {
  const sql = `
    SELECT
      r.id,
      r.name,
      r.description
    FROM roles r
    WHERE COALESCE((to_jsonb(r) ->> 'is_active')::boolean, true) = true
      AND (to_jsonb(r) ->> 'deleted_at') IS NULL
    ORDER BY r.name ASC
  `;
  const result = await pool.query(sql);
  return result.rows || [];
}

async function listPermissions() {
  const sql = `
    SELECT id, name, module, action, created_at, updated_at
    FROM permissions
    ORDER BY module ASC, action ASC, name ASC
  `;
  const result = await pool.query(sql);
  return result.rows || [];
}

async function listMenuItems() {
  const sql = `
    SELECT id, name, path, icon, parent_id, order_index
    FROM menu_items
    ORDER BY order_index ASC, name ASC
  `;
  const result = await pool.query(sql);
  return result.rows || [];
}

async function getRolePermissionIds(roleId) {
  if (!roleId) return [];
  const sql = `
    SELECT permission_id
    FROM role_permissions
    WHERE role_id = $1
    ORDER BY permission_id
  `;
  const result = await pool.query(sql, [roleId]);
  return (result.rows || []).map((r) => r.permission_id);
}

async function getRoleMenuIds(roleId) {
  if (!roleId) return [];
  const sql = `
    SELECT DISTINCT mp.menu_id
    FROM role_permissions rp
    JOIN menu_permissions mp ON mp.permission_id = rp.permission_id
    WHERE rp.role_id = $1
    ORDER BY mp.menu_id
  `;
  const result = await pool.query(sql, [roleId]);
  return (result.rows || []).map((r) => r.menu_id);
}

async function createRole({ name, description = null, isActive = true }) {
  const sql = `
    INSERT INTO roles (name, description, is_active)
    VALUES ($1, $2, $3)
    RETURNING id, name, description, is_active, created_at, updated_at
  `;
  const result = await pool.query(sql, [name, description, isActive]);
  return result.rows?.[0] || null;
}

async function updateRole({ roleId, name, description, isActive }) {
  if (!roleId) return null;
  const sql = `
    UPDATE roles
    SET
      name = COALESCE($2, name),
      description = COALESCE($3, description),
      is_active = COALESCE($4, is_active)
    WHERE id = $1
    RETURNING id, name, description, is_active, created_at, updated_at
  `;
  const result = await pool.query(sql, [roleId, name ?? null, description ?? null, isActive ?? null]);
  return result.rows?.[0] || null;
}

async function replaceRolePermissions({ roleId, permissionIds = [] }) {
  if (!roleId) return;
  const client = await pool.connect();
  try {
    const permissionIdSet = new Set(permissionIds);
    const allPermissions = await listPermissions();
    const allPermissionIds = (allPermissions || []).map((p) => p.id);
    const isAllPermissionsSelected =
      permissionIds.length > 0 &&
      permissionIdSet.size === allPermissionIds.length &&
      allPermissionIds.every((id) => permissionIdSet.has(id));

    // If user selects ALL permissions, do NOT wipe existing permissions.
    // Merge instead, to keep UI "All" interactions order-independent.
    if (isAllPermissionsSelected) {
      await client.query("BEGIN");
      for (const permissionId of permissionIdSet) {
        await client.query(
          `
            INSERT INTO role_permissions (role_id, permission_id)
            VALUES ($1, $2)
            ON CONFLICT (role_id, permission_id) DO NOTHING
          `,
          [roleId, permissionId]
        );
      }
      await client.query("COMMIT");
      return;
    }

    await client.query("BEGIN");
    await client.query("DELETE FROM role_permissions WHERE role_id = $1", [roleId]);
    for (const permissionId of permissionIds) {
      await client.query(
        `
          INSERT INTO role_permissions (role_id, permission_id)
          VALUES ($1, $2)
          ON CONFLICT (role_id, permission_id) DO NOTHING
        `,
        [roleId, permissionId]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function replaceRoleMenus({ roleId, menuIds = [] }) {
  if (!roleId) return;

  // If user selects ALL menus, we should NOT wipe existing permissions.
  // We only "merge" required menu permissions into role_permissions,
  // so any previously-selected permissions remain intact.
  const allMenuItems = await listMenuItems();
  const allMenuIds = (allMenuItems || []).map((m) => m.id);
  const menuIdSet = new Set(menuIds);
  const isAllMenusSelected =
    menuIds.length > 0 &&
    menuIdSet.size === allMenuIds.length &&
    allMenuIds.every((id) => menuIdSet.has(id));

  const permissionSql = `
    SELECT DISTINCT permission_id
    FROM menu_permissions
    WHERE menu_id = ANY($1::uuid[])
  `;
  const permResult = menuIds.length
    ? await pool.query(permissionSql, [menuIds])
    : { rows: [] };
  const permissionIds = (permResult.rows || []).map((r) => r.permission_id);

  if (isAllMenusSelected) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const permissionId of permissionIds) {
        await client.query(
          `
            INSERT INTO role_permissions (role_id, permission_id)
            VALUES ($1, $2)
            ON CONFLICT (role_id, permission_id) DO NOTHING
          `,
          [roleId, permissionId]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    return;
  }

  await replaceRolePermissions({ roleId, permissionIds });
}

async function getRoleIdByRoleName(roleName) {
  if (!roleName) return null;
  const result = await pool.query(
    "SELECT id FROM roles WHERE name = $1 LIMIT 1",
    [roleName]
  );
  return result.rows?.[0]?.id ?? null;
}

async function getRoleById(roleId) {
  if (!roleId) return null;
  const result = await pool.query(
    `
      SELECT
        r.id,
        r.name,
        r.description,
        COALESCE((to_jsonb(r) ->> 'is_active')::boolean, true) AS is_active
      FROM roles r
      WHERE r.id = $1
        AND COALESCE((to_jsonb(r) ->> 'is_active')::boolean, true) = true
        AND (to_jsonb(r) ->> 'deleted_at') IS NULL
      LIMIT 1
    `,
    [roleId]
  );
  return result.rows?.[0] ?? null;
}

async function roleHasPermission({ roleId, permissionName }) {
  if (!roleId || !permissionName) return false;
  const result = await pool.query(
    `
      SELECT 1
      FROM role_permissions rp
      JOIN permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = $1
        AND p.name = $2
      LIMIT 1
    `,
    [roleId, permissionName]
  );
  return Boolean(result.rows?.[0]);
}

module.exports = {
  getPermissionNamesByRoleId,
  getPermissionNamesByRoleName,
  getMenuForRole,
  getRoleIdByRoleName,
  getRoleById,
  roleHasPermission,
  listActiveRoles,
  listRoles,
  listPermissions,
  listMenuItems,
  getRolePermissionIds,
  getRoleMenuIds,
  createRole,
  updateRole,
  replaceRolePermissions,
  replaceRoleMenus,
};
