"use client";

import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { Toast } from "./toastTypes";

type ToastContextValue = {
  toasts: Toast[];
  pushToast: (t: Omit<Toast, "id">) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const pushToast = useCallback((t: Omit<Toast, "id">) => {
    const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`;
    const toast: Toast = { id, ...t };
    setToasts((prev) => [toast, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 4200);
  }, []);

  const value = useMemo(() => ({ toasts, pushToast }), [toasts, pushToast]);

  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

export function useToasts() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToasts must be used within ToastProvider");
  return {
    success: (title: string, message?: string) => ctx.pushToast({ tone: "success", title, message }),
    error: (title: string, message?: string) => ctx.pushToast({ tone: "error", title, message }),
    info: (title: string, message?: string) => ctx.pushToast({ tone: "info", title, message }),
  };
}

export function ToastHost() {
  const ctx = useContext(ToastContext);
  if (!ctx) return null;

  return (
    <div className="toastHost" aria-live="polite" aria-relevant="additions">
      {ctx.toasts.map((t) => {
        const toneColor =
          t.tone === "success" ? "var(--success)" : t.tone === "error" ? "var(--danger)" : "var(--primary)";
        return (
          <div key={t.id} className="toast" style={{ borderLeft: `4px solid ${toneColor}` }}>
            <div>
              <div className="toastTitle">{t.title}</div>
              {t.message ? <div className="toastMsg">{t.message}</div> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

