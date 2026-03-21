"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { usePagePermission, useProtected } from "@/contexts/ProtectedContext";
import { apiRequest } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table } from "@/components/ui/Table";
import { TableRowSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToasts } from "@/components/feedback/ToastProvider";
import { Modal } from "@/components/ui/Modal";
import { z } from "zod";

const PAGE_SIZE = 25;

const editSchema = z
  .object({
    employee_code: z.string().min(1).max(50),
    email: z.string().email("Invalid email"),
    first_name: z.string().min(1).max(100),
    last_name: z.string().min(1).max(100),
    phone: z
      .preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
        z.string().regex(/^\+?[1-9]\d{1,14}$/, "E.164 format").optional()
      )
      .optional(),
    position: z
      .preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
        z.string().min(1).max(100).optional()
      )
      .optional(),
    department: z
      .preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
        z.string().min(1).max(100).optional()
      )
      .optional(),
    division_id: z.string().uuid("Division is required"),
    join_date: z.string().min(1, "Join date required"),
    status: z.enum(["active", "inactive", "terminated"]),
    role_id: z.string().uuid("Role is required"),
  })
  .refine(
    (data) => {
      const d = new Date(data.join_date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      d.setHours(0, 0, 0, 0);
      return d <= today;
    },
    { message: "Join date must not be in the future", path: ["join_date"] }
  );

type EditFormState = z.infer<typeof editSchema>;
type RoleOption = {
  id: string;
  name: string;
  description: string | null;
};
type DivisionOption = { id: string; name: string };

export default function EmployeesPage() {
  const router = useRouter();
  const { hasPermission } = useProtected();
  const toasts = useToasts();

  const canViewPage = usePagePermission("employee.read");

  const canCreate = hasPermission("employee.create");
  const canUpdate = hasPermission("employee.update");
  const canDelete = hasPermission("employee.delete");
  const canChangeRole = hasPermission("rbac.manage") || hasPermission("employee.update");
  const canManageAuth = hasPermission("rbac.manage");

  const [employees, setEmployees] = useState<any[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [divisions, setDivisions] = useState<DivisionOption[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [divisionsLoading, setDivisionsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive" | "terminated"
  >("all");

  const [editOpen, setEditOpen] = useState(false);
  const [editTargetId, setEditTargetId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetGeneratedCreds, setResetGeneratedCreds] = useState<{
    email: string;
    temporary_password: string;
  } | null>(null);

  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateTargetId, setDeactivateTargetId] = useState<string | null>(null);
  const [deactivateSubmitting, setDeactivateSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<{ employees: any[] }>(
          `/api/employees?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
          { method: "GET" }
        );
        if (!res.success) throw new Error(res.message || "Failed to load employees");
        if (!cancelled) setEmployees(res.data?.employees ?? []);
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message || "Access denied");
          toasts.error("Employees", e?.message || "Failed to load.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    async function loadRoles() {
      try {
        setRolesLoading(true);
        const res = await apiRequest<{ roles: RoleOption[] }>("/api/roles", { method: "GET" });
        if (!cancelled) {
          if (res.success) {
            setRoles(res.data?.roles ?? []);
          } else {
            setRoles([]);
          }
        }
      } catch {
        if (!cancelled) setRoles([]);
      } finally {
        if (!cancelled) setRolesLoading(false);
      }
    }
    if (canUpdate) {
      void loadRoles();
    }
    return () => {
      cancelled = true;
    };
  }, [canUpdate]);

  useEffect(() => {
    let cancelled = false;
    async function loadDivisions() {
      try {
        setDivisionsLoading(true);
        const res = await apiRequest<{ divisions: DivisionOption[] }>("/api/divisions", { method: "GET" });
        if (!cancelled) setDivisions(res.success ? res.data?.divisions ?? [] : []);
      } finally {
        if (!cancelled) setDivisionsLoading(false);
      }
    }
    if (canUpdate) void loadDivisions();
    return () => {
      cancelled = true;
    };
  }, [canUpdate]);

  const filtered = useMemo(() => {
    const statusOk = (e: any) => statusFilter === "all" || e.status === statusFilter;
    const base = employees.filter(statusOk);
    if (!search.trim()) return base;
    const q = search.trim().toLowerCase();
    return base.filter(
      (e) =>
        (e.employee_code && String(e.employee_code).toLowerCase().includes(q)) ||
        (e.first_name && String(e.first_name).toLowerCase().includes(q)) ||
        (e.last_name && String(e.last_name).toLowerCase().includes(q)) ||
        (e.email && String(e.email).toLowerCase().includes(q))
    );
  }, [employees, search, statusFilter]);

  if (!canViewPage) {
    return null;
  }

  return (
    <main className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 m-0">Employees</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Employee directory · {loading ? "…" : filtered.length} shown
          </p>
        </div>
        <div className="flex gap-2 items-center">
          <input
            type="search"
            placeholder="Search by name, code, email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input max-w-xs"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="select max-w-xs"
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="terminated">Terminated</option>
          </select>
          {canCreate && (
            <Button
              variant="primary"
              onClick={() => router.push("/protected/employees/new")}
            >
              Create Employee
            </Button>
          )}
        </div>
      </div>

      <Card title="Employee Directory" subtitle="RBAC access enforced by backend.">
        {error && (
          <div className="mb-4">
            <Badge tone="danger">{error}</Badge>
          </div>
        )}

        {loading ? (
          <Table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Email</th>
                <th>Status</th>
                {(canUpdate || canDelete || canManageAuth) && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRowSkeleton key={i} cols={canUpdate || canDelete || canManageAuth ? 5 : 4} />
              ))}
            </tbody>
          </Table>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No employees found"
            description={search ? "Try a different search." : "No records found."}
          />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Status</th>
                  {(canUpdate || canDelete) && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((e) => (
                  <tr key={e.id}>
                    <td>{e.employee_code}</td>
                    <td>
                      {e.first_name} {e.last_name}
                    </td>
                    <td>{e.email ?? "—"}</td>
                    <td>
                      <Badge
                        tone={
                          e.status === "active"
                            ? "success"
                            : e.status === "inactive"
                            ? "warning"
                            : "danger"
                        }
                      >
                        {e.status ?? "—"}
                      </Badge>
                    </td>
                    {(canUpdate || canDelete || canManageAuth) && (
                      <td>
                        <div className="flex flex-wrap gap-2 items-center">
                          {canUpdate && (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setEditTargetId(e.id);
                                setEditForm({
                                  employee_code: e.employee_code ?? "",
                                  email: e.email ?? "",
                                  first_name: e.first_name ?? "",
                                  last_name: e.last_name ?? "",
                                  phone: e.phone ?? "",
                                  position: e.position ?? "",
                                  department: e.department ?? "",
                                  division_id: e.division_id ?? "",
                                  join_date:
                                    e.join_date ?? new Date().toISOString().slice(0, 10),
                                  status: (e.status ?? "active") as EditFormState["status"],
                                  role_id: e.role_id ?? "",
                                });
                                setEditErrors({});
                                setEditOpen(true);
                              }}
                            >
                              Edit
                            </Button>
                          )}
                          {canManageAuth && (
                            <>
                              <Button
                                variant="secondary"
                                onClick={() => {
                                  setResetTargetId(e.id);
                                  setResetConfirmOpen(true);
                                }}
                              >
                                Reset password
                              </Button>
                              <Button
                                variant="secondary"
                                onClick={() => {
                                  setDeactivateTargetId(e.id);
                                  setDeactivateOpen(true);
                                }}
                              >
                                Deactivate
                              </Button>
                            </>
                          )}
                          {canDelete && (
                            <Button
                              variant="danger"
                              onClick={() => {
                                setDeleteTargetId(e.id);
                                setDeleteOpen(true);
                              }}
                            >
                              Delete
                            </Button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
            {employees.length >= PAGE_SIZE && (
              <div className="flex justify-between items-center mt-4">
                <Button
                  variant="secondary"
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <span className="text-sm text-[var(--muted)]">Page {page + 1}</span>
                <Button
                  variant="secondary"
                  disabled={employees.length < PAGE_SIZE}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal
        open={editOpen}
        title="Edit Employee"
        confirmText="Save"
        tone="primary"
        disabledConfirm={editSubmitting}
        onCancel={() => {
          setEditOpen(false);
          setEditSubmitting(false);
          setEditErrors({});
        }}
        onConfirm={() => {
          const run = async () => {
            if (!editTargetId || !editForm) return;
            setEditSubmitting(true);
            setEditErrors({});
            const parsed = editSchema.safeParse(editForm);
            if (!parsed.success) {
              const nextErrors: Record<string, string> = {};
              for (const issue of parsed.error.issues) {
                const key = issue.path[0] ? String(issue.path[0]) : "form";
                nextErrors[key] = issue.message;
              }
              setEditErrors(nextErrors);
              setEditSubmitting(false);
              return;
            }
            try {
              const res = await apiRequest<any>(`/api/employees/${editTargetId}`, {
                method: "PATCH",
                body: parsed.data,
              });
              if (!res.success) throw new Error(res.message || "Failed to update");
              toasts.success("Employees", "Employee updated.");
              setEditOpen(false);
              setEditTargetId(null);
              setEditForm(null);
              setLoading(true);
              const listRes = await apiRequest<{ employees: any[] }>(
                `/api/employees?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
                { method: "GET" }
              );
              if (!listRes.success) throw new Error(listRes.message || "Failed to load employees");
              setEmployees(listRes.data?.employees ?? []);
            } catch (e: any) {
              toasts.error("Employees", e?.message || "Failed to update.");
            } finally {
              setEditSubmitting(false);
              setLoading(false);
            }
          };
          void run();
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
          }}
          className="space-y-4"
        >
          {[
            ["employee_code", "Employee Code", "text"],
            ["first_name", "First Name", "text"],
            ["last_name", "Last Name", "text"],
            ["email", "Email", "email"],
            ["phone", "Phone", "tel"],
            ["position", "Position", "text"],
            ["department", "Department", "text"],
          ].map(([key, label, type]) => {
            const k = key as keyof EditFormState;
            const value = editForm ? String(editForm[k] ?? "") : "";
            const err = editErrors[String(key)];
            return (
              <div key={key}>
                <label className="text-xs text-[var(--muted)] block mb-1">{label}</label>
                <input
                  type={type}
                  value={value}
                  onChange={(ev) => {
                    const v = ev.target.value;
                    setEditForm((prev) => (prev ? { ...prev, [k]: v } : prev));
                  }}
                  className="input w-full"
                />
                {err && <div className="text-xs text-red-600 mt-1">{err}</div>}
              </div>
            );
          })}

          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">Join Date</label>
            <input
              type="date"
              value={editForm?.join_date ?? ""}
              onChange={(ev) => {
                const v = ev.target.value;
                setEditForm((prev) => (prev ? { ...prev, join_date: v } : prev));
              }}
              className="input w-full"
            />
            {editErrors.join_date && (
              <div className="text-xs text-red-600 mt-1">{editErrors.join_date}</div>
            )}
          </div>

          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">Status</label>
            <select
              value={editForm?.status ?? "active"}
              onChange={(ev) => {
                const v = ev.target.value as EditFormState["status"];
                setEditForm((prev) => (prev ? { ...prev, status: v } : prev));
              }}
              className="select w-full"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="terminated">Terminated</option>
            </select>
          </div>

          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">Division</label>
            <select
              value={editForm?.division_id ?? ""}
              onChange={(ev) => {
                const v = ev.target.value;
                setEditForm((prev) => (prev ? { ...prev, division_id: v } : prev));
              }}
              className="select w-full"
              disabled={divisionsLoading}
            >
              <option value="">{divisionsLoading ? "Loading divisions..." : "Select division"}</option>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            {editErrors.division_id && (
              <div className="text-xs text-red-600 mt-1">{editErrors.division_id}</div>
            )}
          </div>

          <div>
            <label className="text-xs text-[var(--muted)] block mb-1">Role</label>
            <select
              value={editForm?.role_id ?? ""}
              onChange={(ev) => {
                const v = ev.target.value;
                setEditForm((prev) => (prev ? { ...prev, role_id: v } : prev));
              }}
              className="select w-full"
              disabled={!canChangeRole || rolesLoading}
            >
              <option value="">
                {rolesLoading ? "Loading roles..." : "Select role"}
              </option>
              {roles.map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>
            {editErrors.role_id && (
              <div className="text-xs text-red-600 mt-1">{editErrors.role_id}</div>
            )}
            {!canChangeRole && (
              <div className="text-xs text-[var(--muted)] mt-1">
                You need <code>rbac.manage</code> or <code>employee.update</code> to change role.
              </div>
            )}
          </div>
        </form>
      </Modal>

      <Modal
        open={deleteOpen}
        title="Delete Employee"
        confirmText="Delete"
        tone="danger"
        disabledConfirm={deleteSubmitting}
        onCancel={() => {
          setDeleteOpen(false);
          setDeleteSubmitting(false);
          setDeleteTargetId(null);
        }}
        onConfirm={() => {
          const run = async () => {
            if (!deleteTargetId) return;
            setDeleteSubmitting(true);
            try {
              const res = await apiRequest<any>(`/api/employees/${deleteTargetId}`, {
                method: "DELETE",
              });
              if (!res.success) throw new Error(res.message || "Failed to delete");
              toasts.success("Employees", "Employee deleted.");
              setDeleteOpen(false);
              setDeleteTargetId(null);
              setLoading(true);
              const listRes = await apiRequest<{ employees: any[] }>(
                `/api/employees?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
                { method: "GET" }
              );
              if (!listRes.success) throw new Error(listRes.message || "Failed to load employees");
              setEmployees(listRes.data?.employees ?? []);
            } catch (e: any) {
              toasts.error("Employees", e?.message || "Failed to delete.");
            } finally {
              setDeleteSubmitting(false);
              setLoading(false);
            }
          };
          void run();
        }}
      >
        <div className="text-sm text-[var(--muted)]">
          This will soft-delete the employee record and revoke their login access.
        </div>
      </Modal>

      <Modal
        open={resetConfirmOpen}
        title="Reset password"
        confirmText="Generate password"
        tone="primary"
        disabledConfirm={resetSubmitting}
        onCancel={() => {
          setResetConfirmOpen(false);
          setResetTargetId(null);
        }}
        onConfirm={() => {
          const run = async () => {
            if (!resetTargetId) return;
            setResetSubmitting(true);
            try {
              const res = await apiRequest<{
                email?: string;
                temporary_password?: string;
              }>(`/api/employees/${resetTargetId}/reset-password`, {
                method: "POST",
                body: {},
              });
              if (!res.success) throw new Error(res.message || "Failed to reset password");
              const email = res.data?.email;
              const temporary_password = res.data?.temporary_password;
              if (!email || !temporary_password) {
                throw new Error("Unexpected response from server");
              }
              setResetGeneratedCreds({ email, temporary_password });
              setResetConfirmOpen(false);
              setResetTargetId(null);
              toasts.success("Employees", "Temporary password generated.");
            } catch (e: any) {
              toasts.error("Employees", e?.message || "Failed to reset password.");
            } finally {
              setResetSubmitting(false);
            }
          };
          void run();
        }}
      >
        <p className="text-sm text-[var(--muted)] m-0">
          A strong temporary password will be generated (same as when creating an employee). The user must change it
          after signing in.
        </p>
      </Modal>

      <Modal
        open={!!resetGeneratedCreds}
        title="Temporary password"
        confirmText="Done"
        tone="primary"
        onCancel={() => setResetGeneratedCreds(null)}
        onConfirm={() => setResetGeneratedCreds(null)}
      >
        <div className="space-y-3 text-sm">
          <p>
            Email: <strong>{resetGeneratedCreds?.email}</strong>
          </p>
          <p className="text-xs text-[var(--danger)] m-0">Password will not be shown again.</p>
          <div className="rounded border border-[var(--border)] p-3 font-mono break-all">
            {resetGeneratedCreds?.temporary_password}
          </div>
          <Button
            variant="secondary"
            type="button"
            onClick={async () => {
              if (!resetGeneratedCreds?.temporary_password) return;
              await navigator.clipboard.writeText(resetGeneratedCreds.temporary_password);
              toasts.success("Employees", "Password copied.");
            }}
          >
            Copy password
          </Button>
        </div>
      </Modal>

      <Modal
        open={deactivateOpen}
        title="Deactivate account"
        confirmText="Deactivate"
        tone="danger"
        disabledConfirm={deactivateSubmitting}
        onCancel={() => {
          setDeactivateOpen(false);
          setDeactivateTargetId(null);
        }}
        onConfirm={() => {
          const run = async () => {
            if (!deactivateTargetId) return;
            setDeactivateSubmitting(true);
            try {
              const res = await apiRequest(`/api/employees/${deactivateTargetId}/deactivate`, {
                method: "POST",
              });
              if (!res.success) throw new Error(res.message || "Failed to deactivate");
              toasts.success("Employees", "Account deactivated.");
              setDeactivateOpen(false);
              setDeactivateTargetId(null);
              setLoading(true);
              const listRes = await apiRequest<{ employees: any[] }>(
                `/api/employees?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`,
                { method: "GET" }
              );
              if (listRes.success) setEmployees(listRes.data?.employees ?? []);
            } catch (e: any) {
              toasts.error("Employees", e?.message || "Failed to deactivate.");
            } finally {
              setDeactivateSubmitting(false);
              setLoading(false);
            }
          };
          void run();
        }}
      >
        <p className="text-sm text-[var(--muted)] m-0">
          The user will no longer be able to sign in. Use with care.
        </p>
      </Modal>
    </main>
  );
}
