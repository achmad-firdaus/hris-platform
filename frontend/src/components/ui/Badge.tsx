import React from "react";

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: "neutral" | "success" | "warning" | "danger";
  children: React.ReactNode;
}) {
  const cls =
    tone === "success"
      ? "badge badgeSuccess"
      : tone === "warning"
        ? "badge badgeWarning"
        : tone === "danger"
          ? "badge badgeDanger"
          : "badge";

  return <span className={cls}>{children}</span>;
}

