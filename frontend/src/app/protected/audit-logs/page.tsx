"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePagePermission, useProtected } from "@/contexts/ProtectedContext";
import { apiRequest } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table } from "@/components/ui/Table";
import { Modal } from "@/components/ui/Modal";
import { Skeleton, TableRowSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToasts } from "@/components/feedback/ToastProvider";
import { toDisplayDateTime } from "@/lib/dateTime";

export default function AuditLogsPage() {
  const router = useRouter();
  const { hasPermission } = useProtected();
  const canViewPage = usePagePermission("audit.read");
  const toasts = useToasts();

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [userId, setUserId] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [includeHash, setIncludeHash] = useState(false);

  const [logs, setLogs] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [hoveredLogId, setHoveredLogId] = useState<string | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    checked: number;
    issueType?: string;
  } | null>(null);

  async function loadLogs(append: boolean) {
    setLoading(true);
    setError(null);
    try {
      const sp = new URLSearchParams();
      if (fromDate) sp.set("from_date", fromDate);
      if (toDate) sp.set("to_date", toDate);
      if (userId) sp.set("user_id", userId);
      if (action) sp.set("action", action);
      if (entityType) sp.set("entity_type", entityType);
      sp.set("limit", "25");
      sp.set("include_hash", includeHash ? "true" : "false");
      if (append && nextCursor) sp.set("cursor", nextCursor);

      const res = await apiRequest<{ records: any[]; nextCursor?: string | null }>(
        `/api/audit-logs?${sp.toString()}`,
        { method: "GET" }
      );
      if (!res.success) throw new Error(res.message || "Unable to load audit logs");
      const records = res.data?.records ?? [];
      setLogs((prev) => (append ? [...prev, ...records] : records));
      setNextCursor(res.data?.nextCursor ?? null);
    } catch (e: any) {
      setError(e?.message || "Access denied");
      toasts.error("Audit Logs", e?.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (verifying) return;
    const t = setTimeout(() => loadLogs(false), 400);
    return () => clearTimeout(t);
  }, [fromDate, toDate, userId, action, entityType, includeHash]); // eslint-disable-line react-hooks/exhaustive-deps

  async function onVerify() {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await apiRequest<{ valid: boolean; checked: number; issueType?: string }>(
        "/api/audit-logs/verify",
        { method: "POST" }
      );
      if (!res.success) throw new Error(res.message || "Verification failed");
      setVerifyResult(res.data ?? null);
      toasts.success("Audit", res.data?.valid ? "Chain valid" : "Chain broken");
    } catch (e: any) {
      setVerifyResult({
        valid: false,
        checked: 0,
        issueType: e?.message || "Verification failed",
      });
      toasts.error("Audit", e?.message);
    } finally {
      setVerifying(false);
    }
  }

  if (!canViewPage) {
    return null;
  }

  return (
    <main className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 m-0">Audit Logs</h1>
          <p className="text-sm text-[var(--muted)] mt-1">System-wide · Hash chain verification</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => loadLogs(false)} disabled={loading}>
            {loading ? "Loading…" : "Refresh"}
          </Button>
          <Button variant="primary" onClick={() => setVerifyOpen(true)} disabled={verifying}>
            {verifying ? "Verifying…" : "Verify Hash Chain"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <Card title="Filters" subtitle="Append-only logs; use filters to focus.">
          <div className="grid gap-3">
            <div className="field">
              <div className="label">From</div>
              <input
                className="input"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="field">
              <div className="label">To</div>
              <input
                className="input"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
            <div className="field">
              <div className="label">User ID (optional)</div>
              <input
                className="input"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="UUID"
              />
            </div>
            <div className="field">
              <div className="label">Action (optional)</div>
              <input
                className="input"
                value={action}
                onChange={(e) => setAction(e.target.value)}
                placeholder="e.g. auth_login_failed"
              />
            </div>
            <div className="field">
              <div className="label">Entity Type (optional)</div>
              <input
                className="input"
                value={entityType}
                onChange={(e) => setEntityType(e.target.value)}
                placeholder="leave, employee…"
              />
            </div>
            <label className="flex gap-2 items-center">
              <input
                type="checkbox"
                checked={includeHash}
                onChange={(e) => setIncludeHash(e.target.checked)}
              />
              <span className="text-sm text-[var(--muted)]">Include stored hash</span>
            </label>
          </div>
        </Card>

        <Card title="Verification" subtitle="Detects tampering using chained hashes.">
          {verifyResult ? (
            <div className="space-y-2">
              <Badge tone={verifyResult.valid ? "success" : "danger"}>
                {verifyResult.valid ? "Chain valid" : "Chain broken"}
              </Badge>
              <p className="text-sm text-[var(--muted)]">
                Checked: <strong>{verifyResult.checked}</strong> entries.
              </p>
              {!verifyResult.valid && verifyResult.issueType && (
                <p className="text-sm text-[var(--muted)]">
                  Issue: <strong>{verifyResult.issueType}</strong>
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-[var(--muted)] leading-relaxed">
              Verification recomputes hashes for the system-wide audit stream. For large datasets,
              it runs with pagination on the server.
            </p>
          )}
        </Card>
      </div>

      <Card title="Audit Entries" subtitle={loading ? "Loading…" : `${logs.length} results`}>
        {error && (
          <div className="mb-4">
            <Badge tone="danger">{error}</Badge>
          </div>
        )}
        {loading && logs.length === 0 ? (
          <Table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Entity</th>
                <th>User</th>
                {includeHash ? <th>Hash</th> : null}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRowSkeleton key={i} cols={includeHash ? 5 : 4} />
              ))}
            </tbody>
          </Table>
        ) : logs.length === 0 ? (
          <EmptyState title="No audit logs matched your filters." />
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>User</th>
                  {includeHash ? <th>Hash</th> : null}
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr
                    key={l.id}
                    style={
                      l.action === "audit_chain_broken" || l.metadata?.severity === "CRITICAL"
                        ? { background: "rgba(239,68,68,0.06)" }
                        : undefined
                    }
                    onMouseEnter={() => setHoveredLogId(l.id)}
                    onMouseLeave={() => setHoveredLogId(null)}
                  >
                    <td>{toDisplayDateTime(l.created_at)}</td>
                    <td>{l.action}</td>
                    <td>
                      {(() => {
                        const meta =
                          l.metadata && typeof l.metadata === "object" ? (l.metadata as Record<string, any>) : null;
                        const metaEntries = meta ? Object.entries(meta).slice(0, 4) : [];
                        return (
                          <div>
                            <code className="text-xs">
                              {l.entity_type}:{l.entity_id}
                            </code>
                            {hoveredLogId === l.id && metaEntries.length > 0 && (
                              <div className="mt-2 rounded-lg border border-[var(--border)] bg-white/90 p-2">
                                <div className="text-[11px] font-semibold">Metadata</div>
                                <div className="mt-1 text-[11px] text-[var(--muted)]">
                                  {metaEntries.map(([k, v]) => (
                                    <div key={k} className="flex gap-2">
                                      <code className="shrink-0">{k}</code>
                                      <span className="truncate">{String(v)}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td>{l.user_id}</td>
                    {includeHash ? (
                      <td className="max-w-[240px] truncate">{l.hash ? String(l.hash) : "—"}</td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
            {nextCursor && (
              <div className="mt-4">
                <Button variant="secondary" onClick={() => loadLogs(true)} disabled={loading}>
                  {loading ? "Loading…" : "Load more"}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal
        open={verifyOpen}
        title="Verify audit hash chain"
        confirmText={verifying ? "Verifying…" : "Start"}
        tone="primary"
        onCancel={() => setVerifyOpen(false)}
        onConfirm={async () => {
          setVerifyOpen(false);
          await onVerify();
        }}
        disabledConfirm={verifying}
      >
        This recomputes the system-wide audit chain hashes and logs a critical security alert if a
        break is detected.
      </Modal>
    </main>
  );
}
