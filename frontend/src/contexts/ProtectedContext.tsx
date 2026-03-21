"use client";

import React, { createContext, useCallback, useContext, useMemo, useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { getMustChangePasswordFromToken } from "@/lib/authUtils";
import { apiRequest } from "@/lib/apiClient";
import { ProtectedShell } from "@/components/app/ProtectedShell";

export type MenuItem = {
  id: string;
  name: string;
  path: string;
  icon: string | null;
  parent_id: string | null;
  order_index: number;
};

type ProtectedContextValue = {
  role: string | null;
  menu: MenuItem[];
  permissions: string[];
  loading: boolean;
  error: string | null;
  hasPermission: (permission: string) => boolean;
};

const ProtectedContext = createContext<ProtectedContextValue | null>(null);

export function useProtected() {
  const ctx = useContext(ProtectedContext);
  if (!ctx) throw new Error("useProtected must be used within ProtectedLayout or a protected route");
  return ctx;
}

export function usePermission(permission: string): boolean {
  const ctx = useContext(ProtectedContext);
  if (!ctx) return false;
  return ctx.hasPermission(permission);
}

/**
 * usePagePermission(required)
 * - Page-level guard that redirects to /protected/dashboard when the user lacks permission.
 * - Returns true when the page is allowed to render, false otherwise.
 * - Prevents flicker by returning false while auth is still loading.
 */
export function usePagePermission(required: string | string[]): boolean {
  const router = useRouter();
  const ctx = useContext(ProtectedContext);

  if (!ctx) {
    // Outside of ProtectedLayout, treat as not allowed.
    return false;
  }

  const { loading, error, hasPermission } = ctx;

  const isAllowed = useMemo(() => {
    if (loading || error) return false;
    if (Array.isArray(required)) {
      return required.some((perm) => hasPermission(perm));
    }
    return hasPermission(required);
  }, [loading, error, required, hasPermission]);

  useEffect(() => {
    if (loading || error) return;
    if (!isAllowed) {
      router.replace("/protected/dashboard");
    }
  }, [loading, error, isAllowed, router]);

  return isAllowed;
}

export function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const auth = useAuth();

  const [profileRole, setProfileRole] = useState<string | null>(null);
  const mustChangePassword = useMemo(
    () => getMustChangePasswordFromToken(auth.accessToken),
    [auth.accessToken]
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);

  const hasPermission = useCallback((permission: string) => {
    return permissions.includes("*") || permissions.includes(permission);
  }, [permissions]);

  const value = useMemo<ProtectedContextValue>(
    () => ({ role: profileRole, menu, permissions, loading, error, hasPermission }),
    [profileRole, menu, permissions, loading, error, hasPermission]
  );

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        if (auth.accessToken) {
          auth.setAuthState(auth.accessToken);
        } else {
          await auth.silentRefresh();
        }
        if (!cancelled) setError(null);
        const me = await apiRequest<{ profile?: { role?: string } }>("/api/employees/me", { method: "GET" });
        if (!cancelled && me.success) {
          setProfileRole(me.data?.profile?.role ?? null);
        }
      } catch {
        if (!cancelled) {
          setError("Please sign in again.");
          router.push("/login");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    boot();
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!auth.accessToken) return;
    if (!mustChangePassword) return;
    if (pathname?.startsWith("/change-password")) return;
    router.replace("/change-password");
  }, [auth.accessToken, mustChangePassword, pathname, router]);

  useEffect(() => {
    if (!auth.accessToken || loading || error) return;
    if (mustChangePassword) return;
    let cancelled = false;

    (async () => {
      try {
        const res = await apiRequest<{ menu: MenuItem[]; permissions: string[] }>("/api/menu", { method: "GET" });
        if (!cancelled && res.success && res.data) {
          const rawMenu = res.data.menu ?? [];
          setMenu(rawMenu.filter((m) => m.path !== "/protected/users"));
          setPermissions(res.data.permissions ?? []);
          if (process.env.NEXT_PUBLIC_RBAC_DEBUG === "true") {
            // Store debug info without writing to browser console (keeps logs production-safe).
            (globalThis as any).__RBAC_DEBUG__ = {
              menuCount: (res.data.menu ?? []).length,
              menuPaths: (res.data.menu ?? []).map((m) => m.path),
              permissions: res.data.permissions ?? [],
            };
          }
        }
      } catch {
        if (!cancelled) {
          setMenu([]);
          setPermissions([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [auth.accessToken, loading, error, mustChangePassword]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg)]">
        <div className="animate-pulse text-[var(--muted)] text-sm font-medium">
          Checking session…
        </div>
      </div>
    );
  }

  if (error) {
    return null;
  }

  return (
    <ProtectedContext.Provider value={value}>
      <ProtectedShell role={profileRole} menu={menu} permissions={permissions}>
        {children}
      </ProtectedShell>
    </ProtectedContext.Provider>
  );
}
