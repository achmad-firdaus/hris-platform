"use client";

import { useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToasts } from "@/components/feedback/ToastProvider";
import { usePagePermission } from "@/contexts/ProtectedContext";
import { apiRequest } from "@/lib/apiClient";

type Division = { id: string; name: string };
type UserOption = { user_id: string; display_name: string; email: string; role: string };
type Step = { step_order: number; approver_user_id: string };

export default function ApprovalManagementPage() {
  const canManage = usePagePermission("rbac.manage");
  const toasts = useToasts();
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [divisionId, setDivisionId] = useState("");
  const [name, setName] = useState("");
  const [steps, setSteps] = useState<Step[]>([{ step_order: 1, approver_user_id: "" }]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadMeta() {
      const res = await apiRequest<{ divisions: Division[]; users: UserOption[] }>(
        "/api/leave/approval-configs/meta",
        { method: "GET" }
      );
      if (!cancelled && res.success && res.data) {
        setDivisions(res.data.divisions ?? []);
        setUsers(res.data.users ?? []);
        const firstDivision = res.data.divisions?.[0]?.id ?? "";
        setDivisionId(firstDivision);
      }
    }
    if (canManage) loadMeta();
    return () => {
      cancelled = true;
    };
  }, [canManage]);

  useEffect(() => {
    let cancelled = false;
    async function loadConfig() {
      if (!divisionId) return;
      const res = await apiRequest<{ config: any }>(`/api/leave/approval-configs/${divisionId}`, {
        method: "GET",
      });
      if (!cancelled) {
        if (res.success && res.data?.config) {
          setName(res.data.config.name || "");
          const nextSteps = (res.data.config.steps ?? []).map((s: any) => ({
            step_order: Number(s.step_order),
            approver_user_id: s.approver_user_id,
          }));
          setSteps(nextSteps.length ? nextSteps : [{ step_order: 1, approver_user_id: "" }]);
        } else {
          setName("Default Approval Flow");
          setSteps([{ step_order: 1, approver_user_id: "" }]);
        }
      }
    }
    if (canManage) loadConfig();
    return () => {
      cancelled = true;
    };
  }, [canManage, divisionId]);

  const selectedApprovers = useMemo(
    () => new Set(steps.map((s) => s.approver_user_id).filter(Boolean)),
    [steps]
  );

  if (!canManage) return null;

  function setStepApprover(index: number, approver_user_id: string) {
    setSteps((prev) =>
      prev.map((s, idx) => (idx === index ? { ...s, approver_user_id } : { ...s, step_order: idx + 1 }))
    );
  }

  function addStep() {
    setSteps((prev) => [...prev, { step_order: prev.length + 1, approver_user_id: "" }]);
  }

  function removeStep(index: number) {
    setSteps((prev) => prev.filter((_, i) => i !== index).map((s, i) => ({ ...s, step_order: i + 1 })));
  }

  function moveStep(index: number, dir: -1 | 1) {
    setSteps((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.map((s, i) => ({ ...s, step_order: i + 1 }));
    });
  }

  async function save() {
    if (!divisionId) return;
    setSaving(true);
    try {
      const res = await apiRequest(`/api/leave/approval-configs/${divisionId}`, {
        method: "PUT",
        body: { name, steps },
      });
      if (!res.success) throw new Error(res.message || "Failed to save");
      toasts.success("Approval config saved");
    } catch (err: any) {
      toasts.error("Approval config", err?.message || "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="p-4 md:p-6">
      <Card title="Approval Management" subtitle="Division-based leave approval configuration">
        <div className="grid gap-4 max-w-3xl mt-4">
          <div className="field">
            <div className="label">Division</div>
            <select className="select" value={divisionId} onChange={(e) => setDivisionId(e.target.value)}>
              {divisions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <div className="label">Config Name</div>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="field">
            <div className="label">Steps</div>
            <div className="grid gap-2">
              {steps.map((step, index) => (
                <div className="flex gap-2 items-center" key={`${step.step_order}-${index}`}>
                  <div className="text-sm w-16">{step.step_order}</div>
                  <select
                    className="select"
                    value={step.approver_user_id}
                    onChange={(e) => setStepApprover(index, e.target.value)}
                  >
                    <option value="">Select approver</option>
                    {users.map((u) => {
                      const disabled =
                        selectedApprovers.has(u.user_id) && u.user_id !== step.approver_user_id;
                      return (
                        <option key={u.user_id} value={u.user_id} disabled={disabled}>
                          {u.display_name} ({u.email})
                        </option>
                      );
                    })}
                  </select>
                  <Button variant="secondary" type="button" onClick={() => moveStep(index, -1)} disabled={index === 0}>
                    Up
                  </Button>
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => moveStep(index, 1)}
                    disabled={index === steps.length - 1}
                  >
                    Down
                  </Button>
                  <Button variant="danger" type="button" onClick={() => removeStep(index)} disabled={steps.length === 1}>
                    Remove
                  </Button>
                </div>
              ))}
            </div>
            <div className="mt-2">
              <Button type="button" variant="secondary" onClick={addStep}>
                + Add Step
              </Button>
            </div>
          </div>

          <div>
            <Button variant="primary" onClick={save} disabled={saving}>
              {saving ? "Saving..." : "Save Config"}
            </Button>
          </div>
        </div>
      </Card>
    </main>
  );
}
