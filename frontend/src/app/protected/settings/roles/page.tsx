"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useToasts } from "@/components/app/ProtectedShell";
import { apiRequest } from "@/lib/apiClient";

type Role = {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  permission_ids: string[];
  menu_ids: string[];
};

type Permission = {
  id: string;
  name: string;
  module: string;
  action: string;
};

type MenuItem = {
  id: string;
  name: string;
  path: string;
};

export default function RolesSettingsPage() {
  const toasts = useToasts();
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId]
  );
  const wildcardPermission = useMemo(
    () => permissions.find((p) => p.name === "*") ?? null,
    [permissions]
  );
  const hasAllPermission = useMemo(
    () => Boolean(selectedRole && wildcardPermission && selectedRole.permission_ids.includes(wildcardPermission.id)),
    [selectedRole, wildcardPermission]
  );
  const allPermissionIds = useMemo(() => permissions.map((p) => p.id), [permissions]);
  const allMenuIds = useMemo(() => menus.map((m) => m.id), [menus]);
  const areAllMenusSelected = useMemo(
    () => Boolean(selectedRole && allMenuIds.every((id) => selectedRole.menu_ids.includes(id))),
    [selectedRole, allMenuIds]
  );

  const groupedPermissions = useMemo(() => {
    const group: Record<string, Permission[]> = {};
    for (const p of permissions) {
      group[p.module] = group[p.module] || [];
      group[p.module].push(p);
    }
    return group;
  }, [permissions]);

  async function loadMeta() {
    setLoading(true);
    try {
      const res = await apiRequest<{ roles: Role[]; permissions: Permission[]; menus: MenuItem[] }>("/api/rbac/meta", {
        method: "GET",
      });
      if (!res.success || !res.data) throw new Error("Failed to load RBAC metadata");
      const data = res.data;
      setRoles(data.roles);
      setPermissions(data.permissions);
      setMenus(data.menus);
      setSelectedRoleId((prev) => prev ?? data.roles?.[0]?.id ?? null);
    } catch (e: any) {
      toasts.error("RBAC", e?.message || "Failed to load RBAC metadata");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadMeta();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createRole() {
    const name = prompt("New role name (e.g. hr_staff)");
    if (!name) return;
    try {
      await apiRequest("/api/rbac/roles", {
        method: "POST",
        body: { name, description: "Custom role", is_active: true },
      });
      toasts.success("RBAC", "Role created");
      await loadMeta();
    } catch (e: any) {
      toasts.error("RBAC", e?.message || "Failed to create role");
    }
  }

  async function toggleRoleActive(role: Role) {
    try {
      await apiRequest(`/api/rbac/roles/${role.id}`, {
        method: "PATCH",
        body: { is_active: !role.is_active },
      });
      toasts.success("RBAC", "Role updated");
      await loadMeta();
    } catch (e: any) {
      toasts.error("RBAC", e?.message || "Failed to update role");
    }
  }

  async function renameRole(role: Role) {
    const name = prompt("New role name", role.name);
    if (!name) return;
    try {
      await apiRequest(`/api/rbac/roles/${role.id}`, {
        method: "PATCH",
        body: { name },
      });
      toasts.success("RBAC", "Role renamed");
      await loadMeta();
    } catch (e: any) {
      toasts.error("RBAC", e?.message || "Failed to rename role");
    }
  }

  async function savePermissions(nextPermissionIds: string[]) {
    if (!selectedRole) return;
    try {
      await apiRequest(`/api/rbac/roles/${selectedRole.id}/permissions`, {
        method: "PUT",
        body: { permission_ids: nextPermissionIds },
      });
      toasts.success("RBAC", "Permissions updated");
      await loadMeta();
    } catch (e: any) {
      toasts.error("RBAC", e?.message || "Failed to update permissions");
    }
  }

  async function saveMenus(nextMenuIds: string[]) {
    if (!selectedRole) return;
    try {
      await apiRequest(`/api/rbac/roles/${selectedRole.id}/menus`, {
        method: "PUT",
        body: { menu_ids: nextMenuIds },
      });
      toasts.success("RBAC", "Menu access updated");
      await loadMeta();
    } catch (e: any) {
      toasts.error("RBAC", e?.message || "Failed to update menu access");
    }
  }

  if (loading) {
    return <main className="p-4 md:p-6">Loading RBAC settings…</main>;
  }

  return (
    <main className="p-4 md:p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 m-0">Roles & Permissions</h1>
          <p className="text-sm text-[var(--muted)] mt-1">Fully dynamic, database-driven RBAC management.</p>
        </div>
        <Button onClick={createRole}>Create Role</Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card title="Role List" subtitle="Activate/deactivate and select a role to edit.">
          <div className="space-y-2">
            {roles.map((role) => (
              <div
                key={role.id}
                className={`p-3 rounded-xl border cursor-pointer ${selectedRoleId === role.id ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white"}`}
                onClick={() => setSelectedRoleId(role.id)}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold">{role.name}</div>
                  <Badge tone={role.is_active ? "success" : "neutral"}>{role.is_active ? "active" : "inactive"}</Badge>
                </div>
                <div className="mt-2 flex gap-2">
                  <Button variant="secondary" onClick={() => renameRole(role)}>
                    Edit name
                  </Button>
                  <Button variant="ghost" onClick={() => toggleRoleActive(role)}>
                    {role.is_active ? "Deactivate" : "Activate"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Permission Assignment" subtitle="Checkbox matrix grouped by module.">
          {!selectedRole ? (
            <p className="text-sm text-[var(--muted)]">Select a role first.</p>
          ) : (
            <div className="space-y-4">
              <label className="flex items-center gap-2 text-sm mb-1">
                <input
                  type="checkbox"
                  checked={hasAllPermission || allPermissionIds.every((id) => selectedRole.permission_ids.includes(id))}
                  onChange={(e) => {
                    if (e.target.checked) {
                      savePermissions(allPermissionIds);
                    } else {
                      savePermissions([]);
                    }
                  }}
                />
                <span className="font-semibold">All permissions</span>
              </label>
              {Object.entries(groupedPermissions).map(([module, modulePerms]) => (
                <div key={module} className="border rounded-xl p-3">
                  <div className="font-semibold mb-2" style={{ textTransform: "capitalize" }}>
                    {module}
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {modulePerms.map((perm) => {
                      const checked = hasAllPermission || selectedRole.permission_ids.includes(perm.id);
                      return (
                        <label key={perm.id} className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              let baseIds = selectedRole.permission_ids;
                              if (hasAllPermission && !e.target.checked) {
                                baseIds = allPermissionIds.filter((id) => id !== perm.id);
                              }
                              const next = e.target.checked
                                ? Array.from(new Set([...baseIds, perm.id]))
                                : baseIds.filter((id) => id !== perm.id);
                              savePermissions(next);
                            }}
                          />
                          <span>{perm.action}</span>
                          <span className="text-[var(--muted)]">({perm.name})</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Menu Access" subtitle="Choose visible menus for selected role.">
          {!selectedRole ? (
            <p className="text-sm text-[var(--muted)]">Select a role first.</p>
          ) : (
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm mb-2">
                <input
                  type="checkbox"
                  checked={areAllMenusSelected}
                  onChange={(e) => {
                    if (e.target.checked) {
                      saveMenus(allMenuIds);
                    } else {
                      saveMenus([]);
                    }
                  }}
                />
                <span className="font-semibold">All menus</span>
              </label>
              {menus.map((m) => {
                const checked = selectedRole.menu_ids.includes(m.id);
                return (
                  <label key={m.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...selectedRole.menu_ids, m.id]
                          : selectedRole.menu_ids.filter((id) => id !== m.id);
                        saveMenus(next);
                      }}
                    />
                    <span>{m.name}</span>
                    <span className="text-[var(--muted)]">{m.path}</span>
                  </label>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}

