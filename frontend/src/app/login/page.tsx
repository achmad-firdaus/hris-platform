"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { getMustChangePasswordFromToken } from "@/lib/authUtils";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

export default function LoginPage() {
  const router = useRouter();
  const auth = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const emailOk = useMemo(() => /\S+@\S+\.\S+/.test(email), [email]);
  const passwordOk = useMemo(() => password.length >= 8, [password]);
  const submitDisabled = useMemo(
    () => !emailOk || !passwordOk,
    [emailOk, passwordOk]
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setTouched(true);
    if (!emailOk || !passwordOk) return;
    setSubmitting(true);
    try {
      const token = await auth.login(email, password);
      if (getMustChangePasswordFromToken(token)) {
        return router.replace("/change-password");
      }
      return router.replace("/protected/dashboard");
    } catch (err: any) {
      setError(
        typeof err?.message === "string" ? err.message : "Invalid credentials"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen relative flex flex-col md:flex-row bg-[radial-gradient(1200px_circle_at_0%_0%,rgba(27,42,216,0.12),transparent_55%),linear-gradient(180deg,#020617,#020617)]">
      <div className="flex-1 text-white p-8 md:p-12 flex flex-col justify-center max-w-xl">
        <p className="text-xs uppercase tracking-[0.2em] text-slate-300 mb-3">HRIS Platform</p>
        <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight mb-3">
          Modern HR Operations in one dashboard.
        </h1>
        <p className="text-slate-300 text-sm leading-relaxed max-w-md">
          Sign in to manage employee data, leave workflow, approvals, security alerts, and audit logs with RBAC protection.
        </p>
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[
            "Dashboard insights",
            "Employee directory",
            "Leave & approvals",
            "Role management",
            "Approval workflow",
            "Audit & security logs",
          ].map((feature) => (
            <div
              key={feature}
              className="text-xs md:text-sm rounded-xl border border-slate-700/70 bg-slate-900/60 px-3 py-2 text-slate-200"
            >
              {feature}
            </div>
          ))}
        </div>
        <div className="mt-8 p-4 rounded-2xl bg-slate-900/70 border border-slate-700/80 backdrop-blur">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-[0.16em] mb-2">
            Development login
          </p>
          <p className="text-sm text-slate-100">
            Email: <code className="bg-slate-800 px-1.5 py-0.5 rounded">ivy.admin@acme.example</code>
          </p>
          <p className="text-sm text-slate-100 mt-1">
            Password: <code className="bg-slate-800 px-1.5 py-0.5 rounded">Admin123!</code>
          </p>
        </div>
      </div>

      <main className="flex-1 flex items-center justify-center p-6 md:p-10 bg-[var(--bg)]">
        <div className="w-full max-w-md">
          <Card
            title="Sign in"
            subtitle="Use your account credentials. Access and actions are protected by backend RBAC."
          >
            <form onSubmit={onSubmit} className="grid gap-4 mt-4">
              <div className="field">
                <div className="label">Email</div>
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  onBlur={() => setTouched(true)}
                />
                {touched && !emailOk && (
                  <p className="text-xs text-[var(--danger)] mt-1">Enter a valid email.</p>
                )}
              </div>
              <div className="field">
                <div className="label">Password</div>
                <div className="relative">
                  <input
                    className="input w-full pr-16"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    onBlur={() => setTouched(true)}
                  />
                  <button
                    type="button"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[var(--muted)] hover:text-slate-900"
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
                {touched && !passwordOk && (
                  <p className="text-xs text-[var(--danger)] mt-1">
                    Password must be at least 8 characters.
                  </p>
                )}
              </div>
              {error && (
                <div>
                  <Badge tone="danger">{error}</Badge>
                </div>
              )}
              <div className="flex gap-2">
                <Button variant="primary" type="submit" disabled={submitDisabled || submitting}>
                  {submitting ? "Signing in..." : "Sign in"}
                </Button>
              </div>
            </form>
          </Card>

          <p className="text-xs text-[var(--muted)] mt-4 text-center">
            Tokens are never stored in localStorage. Refresh token uses an HTTP-only cookie.
          </p>
        </div>
      </main>
    </div>
  );
}
