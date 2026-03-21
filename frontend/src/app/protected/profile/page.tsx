"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { apiRequest } from "@/lib/apiClient";
import { useToasts } from "@/components/feedback/ToastProvider";

type Profile = {
  auth_user_id: string;
  email: string;
  role: string;
  first_name: string;
  last_name: string;
  name: string;
};

export default function ProfilePage() {
  const router = useRouter();
  const toasts = useToasts();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiRequest<{ profile: Profile }>("/api/employees/me", { method: "GET" });
        if (!res.success || !res.data?.profile) throw new Error(res.message || "Failed to load profile");
        if (!cancelled) {
          const p = res.data.profile;
          setProfile(p);
          setFirstName(p.first_name || "");
          setLastName(p.last_name || "");
          setEmail(p.email || "");
        }
      } catch (err: any) {
        if (!cancelled) setError(err?.message || "Failed to load profile");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ profile: Profile }>("/api/employees/me", {
        method: "PATCH",
        body: { first_name: firstName, last_name: lastName, email },
      });
      if (!res.success || !res.data?.profile) throw new Error(res.message || "Failed to save profile");
      setProfile(res.data.profile);
      toasts.success("Profile", "Profile updated.");
    } catch (err: any) {
      setError(err?.message || "Failed to save profile");
      toasts.error("Profile", err?.message || "Failed to save profile");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <main className="p-4 md:p-6 text-sm text-[var(--muted)]">Loading profile...</main>;
  }

  return (
    <main className="p-4 md:p-6">
      <div className="mb-6">
        <h1 className="text-xl font-extrabold text-slate-900 m-0">My Profile</h1>
        <p className="text-sm text-[var(--muted)] mt-1">Manage your account information and password.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card title="Profile Info" subtitle="Visible account identity data.">
          <div className="space-y-3 mt-4">
            <div>
              <p className="text-xs text-[var(--muted)]">Name</p>
              <p className="font-semibold">{profile?.name || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--muted)]">Email</p>
              <p className="font-semibold">{profile?.email || "-"}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--muted)]">Role</p>
              <Badge tone="neutral">{profile?.role || "-"}</Badge>
            </div>
          </div>
        </Card>

        <div className="lg:col-span-2">
          <Card title="Edit Profile" subtitle="Update basic information.">
            <form className="space-y-4 mt-4" onSubmit={onSave}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="label">First name</label>
                  <input className="input" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                </div>
                <div>
                  <label className="label">Last name</label>
                  <input className="input" value={lastName} onChange={(e) => setLastName(e.target.value)} />
                </div>
              </div>
              <div>
                <label className="label">Email</label>
                <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>

              {error && <Badge tone="danger">{error}</Badge>}

              <div className="flex flex-wrap gap-2">
                <Button variant="primary" type="submit" disabled={saving}>
                  {saving ? "Saving..." : "Save changes"}
                </Button>
                <Button variant="secondary" type="button" onClick={() => router.push("/change-password")}>
                  Change password
                </Button>
              </div>
            </form>
          </Card>
        </div>
      </div>
    </main>
  );
}

