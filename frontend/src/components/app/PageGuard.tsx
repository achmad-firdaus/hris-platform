"use client";

import React, { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useProtected } from "@/contexts/ProtectedContext";

/**
 * Redirects to /protected/dashboard if current path is not visible in DB-driven menu.
 * Uses menu from /api/menu so access changes apply immediately.
 */
export function PageGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { menu } = useProtected();

  useEffect(() => {
    if (!pathname || pathname === "/protected/dashboard" || pathname === "/protected/profile") return;
    const allowed = menu.some((item) => pathname === item.path || pathname.startsWith(item.path + "/"));
    if (!allowed) {
      router.replace("/protected/dashboard");
    }
  }, [pathname, menu, router]);

  return <>{children}</>;
}
