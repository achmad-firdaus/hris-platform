"use client";

import React, { useEffect, useState } from "react";

export function Modal({
  open,
  title,
  children,
  confirmText = "Confirm",
  cancelText = "Cancel",
  tone = "danger",
  onCancel,
  onConfirm,
  disabledConfirm,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  tone?: "primary" | "danger";
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
  disabledConfirm?: boolean;
}) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
      return;
    }

    if (!rendered) return;

    // Keep mounted briefly so CSS can play exit animation.
    setClosing(true);
    const t = window.setTimeout(() => {
      setRendered(false);
    }, 140);

    return () => window.clearTimeout(t);
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [rendered, onCancel]);

  if (!rendered) return null;

  return (
    <div
      className={`modalOverlay ${closing ? "modalOverlayClosing" : "modalOverlayEnter"}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className={`modal ${closing ? "modalClosing" : "modalEnter"}`}>
        <h2 className="cardTitle">{title}</h2>
        <div style={{ marginTop: 10, color: "var(--muted)", fontSize: 13 }}>{children}</div>
        <div className="modalActions">
          <button type="button" className="btn" onClick={onCancel}>
            {cancelText}
          </button>
          <button
            type="button"
            className={tone === "danger" ? "btn btnDanger" : "btn btnPrimary"}
            onClick={() => onConfirm()}
            disabled={disabledConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

