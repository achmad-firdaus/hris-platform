"use client";

import { Suspense } from "react";
import { ProtectedLayout } from "@/contexts/ProtectedContext";

function ProtectedLoading() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb]">
      <div className="text-slate-500 text-sm font-medium">Loading…</div>
    </div>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ProtectedLoading />}>
      <ProtectedLayout>{children}</ProtectedLayout>
    </Suspense>
  );
}
