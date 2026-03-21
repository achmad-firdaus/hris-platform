"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { apiRequest } from "@/lib/apiClient";
import { clearAuth } from "@/lib/authState";

const PASSWORD_HINT = "Use at least 8 chars with uppercase, lowercase, and number.";

function isStrongPassword(value: string) {
  return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(value);
}

export default function ChangePasswordPage() {
  const router = useRouter();
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const newStrong = useMemo(() => isStrongPassword(newPassword), [newPassword]);
  const matched = useMemo(() => newPassword === confirmPassword, [newPassword, confirmPassword]);
  const disabled = submitting || !oldPassword || !newStrong || !matched;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!newStrong) {
      setError(PASSWORD_HINT);
      return;
    }
    if (!matched) {
      setError("Password confirmation does not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest("/api/auth/change-password", {
        method: "POST",
        body: { old_password: oldPassword, new_password: newPassword },
      });
      if (!res.success) throw new Error(res.message || "Failed to change password");
      clearAuth();
      router.replace("/login");
    } catch (err: any) {
      setError(err?.message || "Failed to change password");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(1200px_circle_at_0%_0%,rgba(27,42,216,0.08),transparent_55%),var(--bg)] flex items-center justify-center p-6">
      <div className="w-full max-w-lg">
        <Card
          title="Change Password"
          subtitle="For security, you must change your temporary password before continuing."
        >
          <form onSubmit={onSubmit} className="grid gap-4 mt-4">
            <div>
              <label className="label">Current password</label>
              <input
                className="input"
                type="password"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
              />
            </div>
            <div>
              <label className="label">New password</label>
              <input
                className="input"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <p className="text-xs text-[var(--muted)] mt-1">{PASSWORD_HINT}</p>
            </div>
            <div>
              <label className="label">Confirm new password</label>
              <input
                className="input"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            {error && <Badge tone="danger">{error}</Badge>}
            <Button variant="primary" type="submit" disabled={disabled}>
              {submitting ? "Updating..." : "Update Password"}
            </Button>
          </form>
        </Card>
      </div>
    </main>
  );
}

