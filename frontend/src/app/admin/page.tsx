"use client";

import { Suspense, useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";

function decodeJwtPayload(token: string): any | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const payloadB64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payloadB64.padEnd(payloadB64.length + (4 - (payloadB64.length % 4)) % 4, "=");
    const json = atob(padded);
    return JSON.parse(
      decodeURIComponent(
        [...json].map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("")
      )
    );
  } catch {
    return null;
  }
}

function AdminPageInner() {
  const router = useRouter();
  const auth = useAuth();
  const role = useMemo(() => {
    if (!auth.accessToken) return null;
    const payload = decodeJwtPayload(auth.accessToken);
    return payload?.role ?? null;
  }, [auth.accessToken]);

  const [booting, setBooting] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        if (!auth.accessToken) await auth.silentRefresh();

        const r = role ?? decodeJwtPayload(auth.accessToken ?? "")?.role ?? null;
        if (r === "employee") return router.replace("/protected/leave");
        return router.replace("/protected/dashboard");
      } catch {
        if (!cancelled) router.push("/login");
      } finally {
        if (!cancelled) setBooting(false);
      }
    }

    boot();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  if (booting) return <main style={{ padding: 24 }}>Checking authorization...</main>;

  return (
    <main>
      <h1>Admin Console</h1>
      <p>Protected by backend RBAC.</p>
    </main>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<main style={{ padding: 24 }}>Checking authorization...</main>}>
      <AdminPageInner />
    </Suspense>
  );
}

