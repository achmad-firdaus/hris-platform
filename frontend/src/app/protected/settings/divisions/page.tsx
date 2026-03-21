"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { usePagePermission } from "@/contexts/ProtectedContext";
import { useToasts } from "@/components/feedback/ToastProvider";
import { apiRequest } from "@/lib/apiClient";

type Division = { id: string; name: string };

export default function DivisionsPage() {
  const canManage = usePagePermission("rbac.manage");
  const toasts = useToasts();
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest<{ divisions: Division[] }>("/api/divisions", { method: "GET" });
      if (!res.success) throw new Error(res.message || "Failed to load divisions");
      setDivisions(res.data?.divisions ?? []);
    } catch (err: any) {
      toasts.error("Divisions", err?.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (canManage) load();
  }, [canManage]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!canManage) return null;

  return (
    <main className="p-4 md:p-6">
      <Card title="Master Divisions" subtitle="Manage division list used by approval configs and employees.">
        <div className="mt-4 flex gap-2">
          <input className="input" placeholder="Division name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button
            variant="primary"
            onClick={async () => {
              if (!name.trim()) return;
              const res = await apiRequest<{ division: Division }>("/api/divisions", {
                method: "POST",
                body: { name: name.trim() },
              });
              if (!res.success) {
                toasts.error("Divisions", res.message);
                return;
              }
              setName("");
              toasts.success("Division created");
              await load();
            }}
          >
            Add Division
          </Button>
        </div>
        <div className="mt-4 space-y-2">
          {loading ? (
            <div className="text-sm text-[var(--muted)]">Loading...</div>
          ) : (
            divisions.map((d) => (
              <div key={d.id} className="flex items-center justify-between border rounded-xl p-3">
                <div className="font-medium">{d.name}</div>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={async () => {
                      const next = prompt("Rename division", d.name);
                      if (!next || next.trim() === d.name) return;
                      const res = await apiRequest(`/api/divisions/${d.id}`, {
                        method: "PATCH",
                        body: { name: next.trim() },
                      });
                      if (!res.success) {
                        toasts.error("Divisions", res.message);
                        return;
                      }
                      toasts.success("Division updated");
                      await load();
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="danger"
                    onClick={async () => {
                      if (!confirm(`Delete division "${d.name}"?`)) return;
                      const res = await apiRequest(`/api/divisions/${d.id}`, { method: "DELETE" });
                      if (!res.success) {
                        toasts.error("Divisions", res.message);
                        return;
                      }
                      toasts.success("Division deleted");
                      await load();
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </main>
  );
}
