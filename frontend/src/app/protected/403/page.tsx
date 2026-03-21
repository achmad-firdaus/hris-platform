"use client";

import Link from "next/link";

export default function ForbiddenPage() {
  return (
    <main className="min-h-[60vh] flex flex-col items-center justify-center p-6">
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Access denied</h1>
      <p className="text-[var(--muted)] text-center max-w-md mb-6">
        You don&apos;t have permission to view this page.
      </p>
      <Link
        href="/protected/dashboard"
        className="btn btnPrimary"
      >
        Back to Dashboard
      </Link>
    </main>
  );
}
