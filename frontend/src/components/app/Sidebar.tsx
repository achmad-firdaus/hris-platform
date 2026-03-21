"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MenuItem } from "@/contexts/ProtectedContext";
import { apiRequest } from "@/lib/apiClient";

type NavGroup = {
  label: string;
  items: MenuItem[];
};

type IconKind = "dashboard" | "employee" | "leave" | "approval" | "audit" | "security" | "settings" | "profile" | "default";

const FAVORITE_KEY = "hris.sidebar.favorites";
const PREF_KEY = "hris.user.preferences";

function normalizeMenuPath(path: string | null | undefined): string {
  const raw = typeof path === "string" ? path.trim() : "";
  if (!raw) return "/protected/dashboard";
  if (!raw.startsWith("/")) return "/protected/dashboard";
  if (!raw.startsWith("/protected")) return "/protected/dashboard";
  return raw;
}

function iconKindForMenu(item: MenuItem): IconKind {
  const path = item.path.toLowerCase();
  const name = item.name.toLowerCase();
  if (path.includes("dashboard") || name.includes("dashboard")) return "dashboard";
  if (path.includes("employee") || name.includes("employee")) return "employee";
  if (path.includes("leave") || name.includes("leave")) return "leave";
  if (path.includes("approval") || name.includes("approval")) return "approval";
  if (path.includes("audit") || name.includes("audit")) return "audit";
  if (path.includes("security") || name.includes("security")) return "security";
  if (path.includes("setting") || name.includes("setting")) return "settings";
  if (path.includes("profile") || name.includes("profile")) return "profile";
  return "default";
}

function MenuIcon({ kind }: { kind: IconKind }) {
  const cls = "w-3.5 h-3.5";
  if (kind === "dashboard") return <svg viewBox="0 0 24 24" fill="none" className={cls}><path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "employee") return <svg viewBox="0 0 24 24" fill="none" className={cls}><circle cx="12" cy="8" r="3.5" stroke="currentColor" strokeWidth="1.7" /><path d="M5 20c0-3.3 3.1-6 7-6s7 2.7 7 6" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "leave") return <svg viewBox="0 0 24 24" fill="none" className={cls}><path d="M5 6h14v13H5z" stroke="currentColor" strokeWidth="1.7" /><path d="M8 3v5M16 3v5M8 12h8" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "approval") return <svg viewBox="0 0 24 24" fill="none" className={cls}><path d="M4 12h9M10 6l6 6-6 6M20 5v14" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "audit") return <svg viewBox="0 0 24 24" fill="none" className={cls}><path d="M6 4h12v16H6z" stroke="currentColor" strokeWidth="1.7" /><path d="M9 9h6M9 13h6" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "security") return <svg viewBox="0 0 24 24" fill="none" className={cls}><path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" stroke="currentColor" strokeWidth="1.7" /><path d="M9.5 12.5l1.8 1.8 3.4-3.4" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "settings") return <svg viewBox="0 0 24 24" fill="none" className={cls}><path d="M12 8.5A3.5 3.5 0 1 0 12 15.5 3.5 3.5 0 1 0 12 8.5z" stroke="currentColor" strokeWidth="1.7" /><path d="M4 12h2m12 0h2M12 4v2m0 12v2M6.5 6.5l1.4 1.4m8.2 8.2 1.4 1.4m0-11-1.4 1.4M7.9 16.1l-1.4 1.4" stroke="currentColor" strokeWidth="1.7" /></svg>;
  if (kind === "profile") return <svg viewBox="0 0 24 24" fill="none" className={cls}><circle cx="12" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.7" /><path d="M5.5 19c1.5-2.8 4-4.2 6.5-4.2S17 16.2 18.5 19" stroke="currentColor" strokeWidth="1.7" /></svg>;
  return <svg viewBox="0 0 24 24" fill="none" className={cls}><circle cx="12" cy="12" r="3" fill="currentColor" /></svg>;
}

export function Sidebar({
  role: _role,
  menu,
  permissions,
}: {
  role: string | null;
  menu: MenuItem[];
  permissions: string[];
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [pendingLeaveCount, setPendingLeaveCount] = useState(0);
  const [securityCount, setSecurityCount] = useState(0);
  const [auditCount, setAuditCount] = useState(0);
  const [pulsingFavoriteId, setPulsingFavoriteId] = useState<string | null>(null);
  const [draggingFavoriteId, setDraggingFavoriteId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(FAVORITE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) setFavoriteIds(parsed.filter((x) => typeof x === "string"));
      const prefRaw = window.localStorage.getItem(PREF_KEY);
      const pref = prefRaw ? JSON.parse(prefRaw) : null;
      if (pref && pref.sidebarCollapsedDefault === true) setCollapsed(true);
    } catch {
      setFavoriteIds([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [leaveRes, securityRes, auditRes] = await Promise.all([
          apiRequest<{
            stats?: { pending_approvals_count?: number; my_pending_requests_count?: number };
          }>("/api/leave/dashboard-summary", { method: "GET" }),
          apiRequest<{ records?: any[] }>("/api/security/alerts?limit=20", { method: "GET" }),
          apiRequest<{ records?: any[] }>("/api/audit-logs?limit=20", { method: "GET" }),
        ]);

        if (cancelled) return;

        if (leaveRes.success) {
          const approvalCount = Number(leaveRes.data?.stats?.pending_approvals_count ?? 0);
          const myCount = Number(leaveRes.data?.stats?.my_pending_requests_count ?? 0);
          setPendingLeaveCount(approvalCount > 0 ? approvalCount : myCount);
        }

        if (securityRes.success) {
          const records = securityRes.data?.records ?? [];
          const criticalCount = records.filter((x: any) => (x.severity || x.metadata?.severity) === "CRITICAL").length;
          setSecurityCount(criticalCount);
        }

        if (auditRes.success) {
          const records = auditRes.data?.records ?? [];
          const chainBrokenCount = records.filter((x: any) => x.action === "audit_chain_broken").length;
          setAuditCount(chainBrokenCount);
        }
      } catch {
        if (!cancelled) {
          setPendingLeaveCount(0);
          setSecurityCount(0);
          setAuditCount(0);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const groupedNav = useMemo(() => {
    const topLevel = menu
      .filter((m) => !m.parent_id)
      .map((m) => ({ ...m, path: normalizeMenuPath(m.path) }))
      .sort((a, b) => a.order_index - b.order_index);
    const groups: Record<string, MenuItem[]> = {
      Overview: [],
      Operations: [],
      Governance: [],
      Settings: [],
      Others: [],
    };

    for (const item of topLevel) {
      const p = item.path.toLowerCase();
      const n = item.name.toLowerCase();
      if (p.includes("dashboard")) groups.Overview.push(item);
      else if (p.includes("employee") || p.includes("leave") || n.includes("employee") || n.includes("leave")) groups.Operations.push(item);
      else if (p.includes("audit") || p.includes("security") || n.includes("audit") || n.includes("security")) groups.Governance.push(item);
      else if (p.includes("setting") || n.includes("setting")) groups.Settings.push(item);
      else groups.Others.push(item);
    }

    const grouped = Object.entries(groups)
      .filter(([, items]) => items.length > 0)
      .map(([label, items]) => ({ label, items })) as NavGroup[];

    const favorites = topLevel.filter((item) => favoriteIds.includes(item.id));
    const nonFavoriteGrouped = grouped
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => !favoriteIds.includes(item.id)),
      }))
      .filter((group) => group.items.length > 0);
    if (favorites.length > 0) return [{ label: "Favorites", items: favorites }, ...nonFavoriteGrouped];
    return nonFavoriteGrouped;
  }, [menu, favoriteIds]);

  const quickAction = useMemo(() => {
    if (permissions.includes("*") || permissions.includes("employee.create")) return { href: "/protected/employees/new", label: "New Employee" };
    if (permissions.includes("leave.create")) return { href: "/protected/leave/new", label: "Request Leave" };
    return { href: "/protected/leave", label: "Open Leave" };
  }, [permissions]);

  function toggleFavorite(menuId: string) {
    setPulsingFavoriteId(menuId);
    window.setTimeout(() => {
      setPulsingFavoriteId((prev) => (prev === menuId ? null : prev));
    }, 220);
    setFavoriteIds((prev) => {
      const next = prev.includes(menuId) ? prev.filter((id) => id !== menuId) : [menuId, ...prev];
      window.localStorage.setItem(FAVORITE_KEY, JSON.stringify(next));
      return next;
    });
  }

  function resetFavorites() {
    setFavoriteIds([]);
    window.localStorage.removeItem(FAVORITE_KEY);
  }

  function moveFavorite(menuId: string, direction: -1 | 1) {
    setFavoriteIds((prev) => {
      const currentIndex = prev.indexOf(menuId);
      if (currentIndex < 0) return prev;
      const nextIndex = currentIndex + direction;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;

      const next = [...prev];
      const [moved] = next.splice(currentIndex, 1);
      next.splice(nextIndex, 0, moved);
      window.localStorage.setItem(FAVORITE_KEY, JSON.stringify(next));
      return next;
    });
  }

  function reorderFavorite(draggedId: string, targetId: string) {
    if (!draggedId || !targetId || draggedId === targetId) return;
    setFavoriteIds((prev) => {
      const from = prev.indexOf(draggedId);
      const to = prev.indexOf(targetId);
      if (from < 0 || to < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      window.localStorage.setItem(FAVORITE_KEY, JSON.stringify(next));
      return next;
    });
  }

  return (
    <aside
      className="sidebar transition-[width] duration-200 ease-in-out flex flex-col"
      style={{ width: collapsed ? 72 : 280, minWidth: collapsed ? 72 : 280 }}
    >
      <div className="sidebarBrand flex-shrink-0 flex items-center justify-between gap-2">
        {!collapsed && (
          <>
            <span className="w-2.5 h-2.5 rounded-full bg-blue-400 flex-shrink-0" />
            <span className="truncate font-extrabold tracking-tight text-[15px]">HRIS</span>
          </>
        )}
        <button
          type="button"
          onClick={() =>
            setCollapsed((c) => {
              const next = !c;
              try {
                const prefRaw = window.localStorage.getItem(PREF_KEY);
                const pref = prefRaw ? JSON.parse(prefRaw) : {};
                window.localStorage.setItem(
                  PREF_KEY,
                  JSON.stringify({ ...pref, sidebarCollapsedDefault: next })
                );
              } catch {
                // ignore preference write failures
              }
              return next;
            })
          }
          className="ml-auto p-1.5 rounded-lg hover:bg-white/10 text-[var(--muted)] hover:text-white transition-colors"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? "»" : "«"}
        </button>
      </div>

      <nav className="sidebarNav flex-1 overflow-x-hidden">
        {groupedNav.length === 0 ? <div className="text-xs text-slate-300/80 px-2 py-3">No menu available</div> : null}
        {groupedNav.map((group) => (
          <div key={group.label} className="sidebarGroup">
            {!collapsed ? <div className="sidebarSectionTitle">{group.label}</div> : null}
            <div className="space-y-1">
              {group.items.map((item) => {
                const href = item.path;
                const active = pathname === href || pathname.startsWith(href + "/");
                const iconKind = iconKindForMenu(item);
                const isFavorite = favoriteIds.includes(item.id);
                const favoriteIndex = favoriteIds.indexOf(item.id);
                const lowerHref = href.toLowerCase();
                const lowerName = item.name.toLowerCase();
                const badgeCount =
                  lowerHref.includes("/leave") || lowerName.includes("leave")
                    ? pendingLeaveCount
                    : lowerHref.includes("/security") || lowerName.includes("security")
                      ? securityCount
                      : lowerHref.includes("/audit") || lowerName.includes("audit")
                        ? auditCount
                        : 0;
                const tooltipText = badgeCount > 0 ? `${item.name} (${badgeCount})` : item.name;
                return (
                  <div
                    key={item.id}
                    className="navItemRow"
                    draggable={!collapsed && group.label === "Favorites"}
                    onDragStart={(e) => {
                      if (group.label !== "Favorites") return;
                      setDraggingFavoriteId(item.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      if (group.label !== "Favorites") return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                    }}
                    onDrop={(e) => {
                      if (group.label !== "Favorites") return;
                      e.preventDefault();
                      if (draggingFavoriteId) reorderFavorite(draggingFavoriteId, item.id);
                      setDraggingFavoriteId(null);
                    }}
                    onDragEnd={() => setDraggingFavoriteId(null)}
                  >
                    <Link
                      className={`navItem ${active ? "navItemActive" : ""} ${collapsed ? "justify-center px-2" : ""}`}
                      href={href}
                      title={collapsed ? tooltipText : undefined}
                      aria-current={active ? "page" : undefined}
                    >
                      <span className={`navItemIcon ${active ? "navItemIconActive" : ""}`}>
                        <MenuIcon kind={iconKind} />
                      </span>
                      {!collapsed ? <span className="navItemText">{item.name}</span> : null}
                      {!collapsed && badgeCount > 0 ? <span className="navItemBadge">{badgeCount}</span> : null}
                    </Link>
                    {!collapsed ? (
                      <div className="favActions">
                        <button
                          type="button"
                          className={`favBtn ${isFavorite ? "favBtnActive" : ""} ${pulsingFavoriteId === item.id ? "favBtnPulse" : ""}`}
                          onClick={() => toggleFavorite(item.id)}
                          aria-label={isFavorite ? "Remove favorite" : "Mark as favorite"}
                          title={isFavorite ? "Unfavorite" : "Favorite"}
                        >
                          ★
                        </button>
                        {group.label === "Favorites" ? (
                          <>
                            <button
                              type="button"
                              className="favBtn"
                              onClick={() => moveFavorite(item.id, -1)}
                              disabled={favoriteIndex <= 0}
                              title="Move up"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="favBtn"
                              onClick={() => moveFavorite(item.id, 1)}
                              disabled={favoriteIndex < 0 || favoriteIndex >= favoriteIds.length - 1}
                              title="Move down"
                            >
                              ↓
                            </button>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {!collapsed ? (
        <div className="sidebarFooter">
          <Link href={quickAction.href} className="quickActionBtn">
            + {quickAction.label}
          </Link>
          {favoriteIds.length > 0 ? (
            <button type="button" className="resetFavBtn" onClick={resetFavorites}>
              Reset favorites
            </button>
          ) : null}
          <p className="text-[11px] text-slate-300/80 leading-relaxed m-0">
            Tip: collapse menu for wider workspace.
          </p>
        </div>
      ) : null}
    </aside>
  );
}

