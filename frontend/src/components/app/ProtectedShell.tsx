"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./Sidebar";
import type { MenuItem } from "@/contexts/ProtectedContext";
import { Navbar } from "./Navbar";
import { PageGuard } from "./PageGuard";
import { ToastHost, ToastProvider, useToasts } from "../feedback/ToastProvider";
import { BottomNav } from "./BottomNav";
import { useAuth } from "@/hooks/useAuth";
import { PageTransition } from "@/components/layout/PageTransition";
import { apiRequest } from "@/lib/apiClient";

function Breadcrumbs() {
  const pathname = usePathname();
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] === "protected") parts.shift();

  const crumbs: string[] = parts.slice();
  if (crumbs.length === 0) return null;

  return (
    <div className="crumbs">
      {crumbs.map((c, idx) => (
        <span key={c + idx} style={{ textTransform: "capitalize" }}>
          {c}
          {idx < crumbs.length - 1 ? <span> / </span> : null}
        </span>
      ))}
    </div>
  );
}

export function ProtectedShell({
  role,
  menu,
  permissions,
  children,
}: {
  role: string | null;
  menu: MenuItem[];
  permissions: string[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const auth = useAuth();
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);
  const rbacDebugEnabled = process.env.NEXT_PUBLIC_RBAC_DEBUG === "true";
  const [userLabel, setUserLabel] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    if (!auth.accessToken) return;
    (async () => {
      try {
        const res = await apiRequest<{ profile?: { name?: string; email?: string } }>("/api/employees/me", {
          method: "GET",
        });
        if (!cancelled && res.success) {
          const profile = res.data?.profile;
          const nextLabel = profile?.name?.trim() || profile?.email?.trim() || null;
          setUserLabel(nextLabel);
        }
      } catch {
        if (!cancelled) setUserLabel(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [auth.accessToken]);

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[var(--bg)] text-slate-900">
        <div className="hidden md:block">
          <div className="appShell">
            <Sidebar role={role} menu={menu} permissions={permissions} />
            <div className="appShellMain">
              <Navbar
                userLabel={userLabel}
                role={role}
                onToggleMobileSidebar={() => setMobileSidebarOpen(true)}
                onLogout={async () => {
                  try {
                    await auth.logout();
                  } catch {
                    // Best-effort: even if logout fails, clear client-side state and redirect.
                  } finally {
                    router.push(`/login`);
                  }
                }}
              />
              <div style={{ padding: "0 18px 12px" }}>
                <Breadcrumbs />
              </div>
              <div className="content">
                <PageTransition>
                  <>
                    {rbacDebugEnabled && (
                      <div className="mb-3 rounded-lg border border-dashed border-[var(--border)] bg-white/80 p-2 text-[11px] text-[var(--muted)]">
                        <div className="font-semibold mb-1">RBAC Debug (frontend)</div>
                        <div>
                          Role: <code>{role ?? "—"}</code>
                        </div>
                        <div>
                          Visible menu paths:{" "}
                          <code>{menu.map((m) => m.path).join(", ") || "—"}</code>
                        </div>
                      </div>
                    )}
                    <PageGuard>{children}</PageGuard>
                  </>
                </PageTransition>
              </div>
              <ToastHost />
            </div>
          </div>
        </div>

        {/* Mobile: top navbar + drawer + bottom nav */}
        <div className="md:hidden pb-14">
          <Navbar
            userLabel={userLabel}
            role={role}
            onToggleMobileSidebar={() => setMobileSidebarOpen(true)}
            onLogout={async () => {
              try {
                await auth.logout();
              } catch {
                // ignore
              } finally {
                router.push(`/login`);
              }
            }}
          />

          {mobileSidebarOpen ? (
            <div
              className="fixed inset-0 z-50"
              role="dialog"
              aria-modal="true"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget) setMobileSidebarOpen(false);
              }}
            >
              <div className="absolute inset-0 bg-black/40" />
              <div className="relative h-full w-[280px]">
                <Sidebar role={role} menu={menu} permissions={permissions} />
              </div>
            </div>
          ) : null}

          <div style={{ padding: "0 14px 12px" }}>
            <Breadcrumbs />
          </div>
          <div className="px-4 pb-8">
            <PageTransition>
              <>
                {rbacDebugEnabled && (
                  <div className="mb-3 rounded-lg border border-dashed border-[var(--border)] bg-white/80 p-2 text-[11px] text-[var(--muted)]">
                    <div className="font-semibold mb-1">RBAC Debug (frontend)</div>
                    <div>
                      Role: <code>{role ?? "—"}</code>
                    </div>
                    <div>
                      Visible menu paths:{" "}
                      <code>{menu.map((m) => m.path).join(", ") || "—"}</code>
                    </div>
                  </div>
                )}
                <PageGuard>{children}</PageGuard>
              </>
            </PageTransition>
          </div>
          <ToastHost />
          <BottomNav />
        </div>
      </div>
    </ToastProvider>
  );
}

// Convenience hook re-export
export { useToasts };

