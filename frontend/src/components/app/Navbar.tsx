"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { Button } from "../ui/Button";
import { Badge } from "../ui/Badge";

export function Navbar({
  userLabel,
  role,
  onToggleMobileSidebar,
  onLogout,
}: {
  userLabel: string | null;
  role: string | null;
  onToggleMobileSidebar?: () => void;
  onLogout: () => void;
}) {
  const router = useRouter();
  return (
    <div className="topbar">
      <div className="topbarTitle min-w-0">
        <div className="font-extrabold tracking-tight text-sm text-slate-900">HRIS Console</div>
        <div className="crumbs flex items-center gap-2 flex-wrap">
          <span className="text-[var(--muted)] text-xs">User</span>
          <Badge tone="neutral">{userLabel ?? "—"}</Badge>
          <span className="text-[var(--muted)] text-xs">Role</span>
          <Badge tone="neutral">
            {role ?? "—"}
          </Badge>
        </div>
      </div>
      <div className="flex gap-2 items-center flex-wrap justify-end">
        {onToggleMobileSidebar ? (
          <Button
            variant="ghost"
            className="md:hidden"
            onClick={onToggleMobileSidebar}
            type="button"
          >
            Menu
          </Button>
        ) : null}
        <Button variant="ghost" className="hidden sm:inline-flex" onClick={() => window.location.reload()} type="button">
          Refresh
        </Button>
        <Button variant="secondary" className="hidden sm:inline-flex" onClick={() => router.push("/protected/profile")} type="button">
          Profile
        </Button>
        <Button variant="danger" onClick={onLogout}>
          Logout
        </Button>
      </div>
    </div>
  );
}

