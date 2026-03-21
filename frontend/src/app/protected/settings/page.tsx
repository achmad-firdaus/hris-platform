"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePagePermission, usePermission, useProtected } from "@/contexts/ProtectedContext";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import {
  DEFAULT_PREFERENCES,
  applyUserPreferences,
  readUserPreferences,
  writeUserPreferences,
  type UserPreferences,
} from "@/lib/userPreferences";

export default function SettingsPage() {
  const router = useRouter();
  const { role } = useProtected();
  const canViewPage = usePagePermission("settings.read");
  const canManageRbac = usePermission("rbac.manage");
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);

  useEffect(() => {
    const prefs = readUserPreferences();
    setPreferences(prefs);
    applyUserPreferences(prefs);
  }, []);

  function updatePreferences(next: UserPreferences) {
    setPreferences(next);
    writeUserPreferences(next);
    applyUserPreferences(next);
  }

  if (!canViewPage) {
    return null;
  }

  return (
    <main className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 m-0">Settings</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Account preferences · Role: <Badge tone="neutral">{role ?? "—"}</Badge>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card title="Preferences" subtitle="All settings are clickable and applied instantly.">
          <div className="space-y-4">
            <div className="field">
              <div className="label">Theme</div>
              <select
                className="select"
                value={preferences.theme}
                onChange={(e) =>
                  updatePreferences({
                    ...preferences,
                    theme: e.target.value as UserPreferences["theme"],
                  })
                }
              >
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </div>
            <div className="field">
              <div className="label">Density</div>
              <select
                className="select"
                value={preferences.density}
                onChange={(e) =>
                  updatePreferences({
                    ...preferences,
                    density: e.target.value as UserPreferences["density"],
                  })
                }
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>
            <div className="field">
              <div className="label">Motion</div>
              <select
                className="select"
                value={preferences.motion}
                onChange={(e) =>
                  updatePreferences({
                    ...preferences,
                    motion: e.target.value as UserPreferences["motion"],
                  })
                }
              >
                <option value="full">Full animation</option>
                <option value="reduced">Reduced motion</option>
              </select>
            </div>
            <label className="flex gap-2 items-center">
              <input
                type="checkbox"
                checked={preferences.sidebarCollapsedDefault}
                onChange={(e) =>
                  updatePreferences({
                    ...preferences,
                    sidebarCollapsedDefault: e.target.checked,
                  })
                }
              />
              <span className="text-sm text-[var(--muted)]">Collapse sidebar by default</span>
            </label>
          </div>
        </Card>

        <Card title="Navigation & Admin" subtitle="Semua tombol aktif. Akses tetap diverifikasi backend.">
          <p className="text-sm text-[var(--muted)] leading-relaxed mb-4">
            Kamu tetap bisa klik semua action. Jika role tidak punya akses, halaman target akan
            menampilkan guard sesuai RBAC.
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              return router.push("/protected/dashboard");
            }}
          >
            Back to Dashboard
          </Button>
          <div className="mt-3">
            <Button
              variant={canManageRbac ? "primary" : "secondary"}
              onClick={() => router.push("/protected/settings/roles")}
            >
              Manage Roles & Permissions
            </Button>
          </div>
          <div className="mt-3">
            <Button
              variant={canManageRbac ? "primary" : "secondary"}
              onClick={() => router.push("/protected/settings/approval-management")}
            >
              Manage Approval Configs
            </Button>
          </div>
          <div className="mt-3">
            <Button
              variant={canManageRbac ? "primary" : "secondary"}
              onClick={() => router.push("/protected/settings/divisions")}
            >
              Manage Divisions
            </Button>
          </div>
        </Card>
      </div>
    </main>
  );
}
