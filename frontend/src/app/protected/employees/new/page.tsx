"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useProtected } from "@/contexts/ProtectedContext";
import { apiRequest } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToasts } from "@/components/feedback/ToastProvider";
import { Modal } from "@/components/ui/Modal";
import { z } from "zod";

const createSchema = z.object({
  employee_code: z.string().min(1, "Employee code required").max(50),
  email: z.string().email("Invalid email"),
  first_name: z.string().min(1, "First name required").max(100),
  last_name: z.string().min(1, "Last name required").max(100),
  phone: z.string().min(1, "Phone required").regex(/^\+?[1-9]\d{1,14}$/, "E.164 format"),
  position: z.string().min(1, "Position required").max(100),
  department: z.string().min(1, "Department required").max(100),
  division_id: z.string().uuid("Division is required"),
  join_date: z.string().min(1, "Join date required"),
  status: z.enum(["active", "inactive", "terminated"]),
  role_id: z.string().uuid("Role is required"),
}).refine(
  (data) => {
    const d = new Date(data.join_date);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    d.setHours(0, 0, 0, 0);
    return d <= today;
  },
  { message: "Join date must not be in the future", path: ["join_date"] }
);

type FormState = z.infer<typeof createSchema>;

const defaultForm: FormState = {
  employee_code: "",
  email: "",
  first_name: "",
  last_name: "",
  phone: "",
  position: "",
  department: "",
  division_id: "",
  join_date: "",
  status: "active",
  role_id: "",
};

type RoleOption = {
  id: string;
  name: string;
  description: string | null;
};
type DivisionOption = { id: string; name: string };

export default function EmployeeNewPage() {
  const router = useRouter();
  const { hasPermission } = useProtected();
  const canCreateEmployee = hasPermission("employee.create");
  const canChangeRole = hasPermission("rbac.manage") || hasPermission("employee.update");
  const toasts = useToasts();

  const [form, setForm] = useState<FormState>(defaultForm);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [divisions, setDivisions] = useState<DivisionOption[]>([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [divisionsLoading, setDivisionsLoading] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [createdCreds, setCreatedCreds] = useState<{ email: string; temporary_password: string } | null>(null);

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
            toasts.error("Roles", res.message || "Failed to load roles.");
            setRoles([]);
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setRoles([]);
          toasts.error("Roles", err?.message || "Failed to load roles.");
        }
      } finally {
        if (!cancelled) setRolesLoading(false);
      }
    }
    void loadRoles();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    async function loadDivisions() {
      try {
        setDivisionsLoading(true);
        const res = await apiRequest<{ divisions: DivisionOption[] }>("/api/divisions", { method: "GET" });
        if (!cancelled) {
          if (res.success) setDivisions(res.data?.divisions ?? []);
          else setDivisions([]);
        }
      } finally {
        if (!cancelled) setDivisionsLoading(false);
      }
    }
    void loadDivisions();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (canChangeRole) return;
    if (form.role_id) return;
    const employeeRole = roles.find((role) => role.name.toLowerCase() === "employee");
    if (employeeRole) {
      setForm((prev) => ({ ...prev, role_id: employeeRole.id }));
    }
  }, [roles, canChangeRole, form.role_id]);

  async function onSubmit(e: FormEvent) {
    if (!form.role_id) {
      setErrors((prev) => ({ ...prev, role_id: "Role is required" }));
      return;
    }
    e.preventDefault();
    setErrors({});
    if (!canCreateEmployee) {
      toasts.error("You don’t have permission", "Admin only.");
      return;
    }
    const parsed = createSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.issues.forEach((i) => {
        const path = i.path[0] as string;
        if (path && !next[path]) next[path] = i.message;
      });
      setErrors(next);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<any>("/api/employees", {
        method: "POST",
        body: parsed.data,
      });
      if (!res.success) {
        toasts.error("Create employee", res.message);
        setSubmitting(false);
        return;
      }
      setCreatedCreds(res.data?.credentials ?? null);
      toasts.success("Employee created");
    } catch (err: any) {
      toasts.error("Create employee", err?.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!canCreateEmployee) {
    router.push("/protected/dashboard");
    return null;
  }

  return (
    <main className="p-4 md:p-6">
      <div className="mb-6">
        <h1 className="text-xl font-extrabold text-slate-900 m-0">Create Employee</h1>
        <p className="text-sm text-[var(--muted)] mt-1">Admin-only</p>
      </div>

      <Card title="New employee" subtitle="All validation is also enforced by the backend.">
        <form onSubmit={onSubmit} className="grid gap-4 max-w-lg mt-4">
          <div className="field">
            <div className="label">Employee Code</div>
            <input
              className="input"
              value={form.employee_code}
              onChange={(e) => setForm((s) => ({ ...s, employee_code: e.target.value }))}
              required
            />
            {errors.employee_code && (
              <p className="text-xs text-[var(--danger)] mt-1">{errors.employee_code}</p>
            )}
          </div>
          <div className="field">
            <div className="label">Email</div>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))}
              required
            />
            {errors.email && <p className="text-xs text-[var(--danger)] mt-1">{errors.email}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="field">
              <div className="label">First Name</div>
              <input
                className="input"
                value={form.first_name}
                onChange={(e) => setForm((s) => ({ ...s, first_name: e.target.value }))}
                required
              />
              {errors.first_name && (
                <p className="text-xs text-[var(--danger)] mt-1">{errors.first_name}</p>
              )}
            </div>
            <div className="field">
              <div className="label">Last Name</div>
              <input
                className="input"
                value={form.last_name}
                onChange={(e) => setForm((s) => ({ ...s, last_name: e.target.value }))}
                required
              />
              {errors.last_name && (
                <p className="text-xs text-[var(--danger)] mt-1">{errors.last_name}</p>
              )}
            </div>
          </div>
          <div className="field">
            <div className="label">Phone (E.164)</div>
            <input
              className="input"
              value={form.phone}
              onChange={(e) => setForm((s) => ({ ...s, phone: e.target.value }))}
              placeholder="+1234567890"
              required
            />
            {errors.phone && <p className="text-xs text-[var(--danger)] mt-1">{errors.phone}</p>}
          </div>
          <div className="field">
            <div className="label">Position</div>
            <input
              className="input"
              value={form.position}
              onChange={(e) => setForm((s) => ({ ...s, position: e.target.value }))}
              required
            />
            {errors.position && (
              <p className="text-xs text-[var(--danger)] mt-1">{errors.position}</p>
            )}
          </div>
          <div className="field">
            <div className="label">Department</div>
            <input
              className="input"
              value={form.department}
              onChange={(e) => setForm((s) => ({ ...s, department: e.target.value }))}
              required
            />
            {errors.department && (
              <p className="text-xs text-[var(--danger)] mt-1">{errors.department}</p>
            )}
          </div>
          <div className="field">
            <div className="label">Division</div>
            <select
              className="select"
              value={form.division_id}
              onChange={(e) => setForm((s) => ({ ...s, division_id: e.target.value }))}
              required
              disabled={divisionsLoading}
            >
              <option value="">{divisionsLoading ? "Loading divisions..." : "Select division"}</option>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            {errors.division_id && <p className="text-xs text-[var(--danger)] mt-1">{errors.division_id}</p>}
          </div>
          <div className="field">
            <div className="label">Join Date</div>
            <input
              className="input"
              type="date"
              value={form.join_date}
              onChange={(e) => setForm((s) => ({ ...s, join_date: e.target.value }))}
              required
            />
            {errors.join_date && (
              <p className="text-xs text-[var(--danger)] mt-1">{errors.join_date}</p>
            )}
          </div>
          <div className="field">
            <div className="label">Status</div>
            <select
              className="select"
              value={form.status}
              onChange={(e) =>
                setForm((s) => ({ ...s, status: e.target.value as FormState["status"] }))
              }
            >
              <option value="active">active</option>
              <option value="inactive">inactive</option>
              <option value="terminated">terminated</option>
            </select>
          </div>
          <div className="field">
            <div className="label">Role</div>
            <select
              className="select"
              value={form.role_id}
              onChange={(e) => setForm((s) => ({ ...s, role_id: e.target.value }))}
              required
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
            {errors.role_id && <p className="text-xs text-[var(--danger)] mt-1">{errors.role_id}</p>}
            {!canChangeRole && (
              <p className="text-xs text-[var(--muted)] mt-1">
                You need <code>rbac.manage</code> or <code>employee.update</code> to change role.
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="primary" type="submit" disabled={submitting}>
              {submitting ? "Creating…" : "Create"}
            </Button>
            <Button
              variant="secondary"
              type="button"
              onClick={() => router.push(`/protected/employees`)}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card>

      <Modal
        open={!!createdCreds}
        title="Temporary Password Generated"
        confirmText="Done"
        tone="primary"
        onCancel={() => {
          setCreatedCreds(null);
          router.push("/protected/employees");
        }}
        onConfirm={() => {
          setCreatedCreds(null);
          router.push("/protected/employees");
        }}
      >
        <div className="space-y-3 text-sm">
          <p>Email: <strong>{createdCreds?.email}</strong></p>
          <p className="text-xs text-[var(--danger)]">Password will not be shown again.</p>
          <div className="rounded border border-[var(--border)] p-3 font-mono break-all">
            {createdCreds?.temporary_password}
          </div>
          <Button
            variant="secondary"
            type="button"
            onClick={async () => {
              if (!createdCreds?.temporary_password) return;
              await navigator.clipboard.writeText(createdCreds.temporary_password);
              toasts.success("Password copied");
            }}
          >
            Copy Password
          </Button>
        </div>
      </Modal>
    </main>
  );
}
