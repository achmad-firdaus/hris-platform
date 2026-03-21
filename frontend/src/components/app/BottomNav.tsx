"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = {
  label: string;
  href: string;
};

const CORE_ITEMS: Item[] = [
  { label: "Home", href: "/protected/dashboard" },
  { label: "Employees", href: "/protected/employees" },
  { label: "Leave", href: "/protected/leave" },
  { label: "Settings", href: "/protected/settings" },
];

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="bottomNav md:hidden" aria-label="Primary navigation">
      {CORE_ITEMS.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`bottomNavItem ${active ? "bottomNavItemActive" : ""}`}
          >
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

