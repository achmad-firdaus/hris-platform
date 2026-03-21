"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { usePagePermission, useProtected } from "@/contexts/ProtectedContext";
import { apiRequest } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table } from "@/components/ui/Table";
import { Skeleton, TableRowSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToasts } from "@/components/feedback/ToastProvider";
import { toDisplayDateTime } from "@/lib/dateTime";

function renderAlertSummary(a: any) {
  const meta = a.metadata || {};
  const sev = meta.severity || a.severity || "";
  const pattern = meta.pattern || a.pattern || "";

  if (a.action === "audit_chain_broken") {
    return {
      headline: `${sev} chain broken`,
      details: { issueType: meta.issueType ?? null, firstBrokenIndex: meta.firstBrokenIndex ?? null },
    };
  }
  if (a.action === "suspicious_activity_detected") {
    const r = meta.results || {};
    const ip = r.ip_address ?? null;
    const count =
      r.failedlogins ??
      r.deniedcount ??
      r.mismatchcount ??
      r.failedLogins ??
      r.deniedCount ??
      r.mismatchCount ??
      null;
    return {
      headline: `${pattern || a.pattern || "suspicious"}${ip ? ` @ ${ip}` : ""}`,
      details: { ip_address: ip, count },
    };
  }
  if (a.action === "rate_limit_exceeded") {
    return { headline: "Rate limit exceeded", details: { route: meta.route ?? null } };
  }
  return { headline: pattern || "security alert", details: {} };
}

export default function SecurityAlertsPage() {
  const router = useRouter();
  const { hasPermission } = useProtected();
  const canReadSecurity = hasPermission("security.read");
  const canViewPage = usePagePermission("security.read");
  const toasts = useToasts();

  const [severity, setSeverity] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [alerts, setAlerts] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedCorrelation, setExpandedCorrelation] = useState<Record<string, boolean>>({});

  function buildQuery(cursor?: string | null) {
    const sp = new URLSearchParams();
    if (severity) sp.set("severity", severity);
    if (fromDate) sp.set("from_date", fromDate);
    if (toDate) sp.set("to_date", toDate);
    if (cursor) sp.set("cursor", cursor);
    return sp.toString();
  }

  async function loadAlerts(append: boolean) {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<any>(
        `/api/security/alerts?${buildQuery(append ? nextCursor : null)}`,
        { method: "GET" }
      );
      if (!res.success) throw new Error(res.message || "Unable to load alerts");
      const records = res.data?.records || [];
      setAlerts((prev) => (append ? [...prev, ...records] : records));
      setNextCursor(res.data?.nextCursor ?? null);
    } catch (e: any) {
      setError(e?.message || "Access denied");
      toasts.error("Security Alerts", e?.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!canReadSecurity) return;
    loadAlerts(false);
  }, [canReadSecurity]); // eslint-disable-line react-hooks/exhaustive-deps

  const groupedAlerts = useMemo(() => {
    const map = new Map<string, any[]>();

    for (const a of alerts) {
      const correlation = a.correlation_id || a.metadata?.correlation_id || "—";
      const existing = map.get(correlation) ?? [];
      existing.push(a);
      map.set(correlation, existing);
    }

    const groups = Array.from(map.entries()).map(([correlationId, items]) => {
      const sorted = items.slice().sort((x, y) => {
        const tx = x.created_at ? new Date(x.created_at).getTime() : 0;
        const ty = y.created_at ? new Date(y.created_at).getTime() : 0;
        return ty - tx;
      });

      const anyCritical = sorted.some((x) => (x.severity || x.metadata?.severity || "") === "CRITICAL");
      const latest = sorted[0];
      const latestSev = latest?.severity || latest?.metadata?.severity || "";
      const latestSummary = latest ? renderAlertSummary(latest) : null;

      return {
        correlationId,
        items: sorted,
        isCritical: anyCritical,
        latestSeverity: anyCritical ? "CRITICAL" : latestSev,
        latestHeadline: latestSummary?.headline ?? "—",
      };
    });

    return groups.sort((a, b) => {
      const ta = a.items?.[0]?.created_at ? new Date(a.items[0].created_at).getTime() : 0;
      const tb = b.items?.[0]?.created_at ? new Date(b.items[0].created_at).getTime() : 0;
      return tb - ta;
    });
  }, [alerts]);

  if (!canViewPage) {
    return null;
  }

  return (
    <main className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 m-0">Security Alerts</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            System-wide · CRITICAL highlighted for fast triage
          </p>
        </div>
        <Badge
          tone={severity === "CRITICAL" ? "danger" : severity ? "warning" : "neutral"}
        >
          {severity ? `Filter: ${severity}` : "All severities"}
        </Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <Card title="Filters" subtitle="System-wide, admin-only.">
          <div className="grid gap-3">
            <div className="field">
              <div className="label">Severity</div>
              <select
                className="select"
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
              >
                <option value="">All</option>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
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
            <Button
              variant="primary"
              onClick={() => loadAlerts(false)}
              disabled={loading}
            >
              {loading ? "Loading…" : "Apply Filters"}
            </Button>
          </div>
        </Card>

        <Card title="What you're seeing" subtitle="Sensitive raw metadata summarized only.">
          <p className="text-sm text-[var(--muted)] leading-relaxed">
            Alerts are written as append-only audit log records. CRITICAL alerts are highlighted
            for fast triage.
          </p>
        </Card>
      </div>

      <Card
        title="Alerts"
        subtitle={
          alerts.length ? `${alerts.length} results loaded` : !loading ? "No alerts found." : "Loading…"
        }
      >
        {error && (
          <div className="mb-4">
            <Badge tone="danger">{error}</Badge>
          </div>
        )}
        {loading && alerts.length === 0 ? (
          <Table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Severity</th>
                <th>Action</th>
                <th>Correlation</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 5 }).map((_, i) => (
                <TableRowSkeleton key={i} cols={5} />
              ))}
            </tbody>
          </Table>
        ) : alerts.length === 0 ? (
          <EmptyState title="No alerts found." />
        ) : (
          <>
            <div className="space-y-3">
              {groupedAlerts.map((g) => {
                const isExpanded = !!expandedCorrelation[g.correlationId];
                const tone =
                  g.latestSeverity === "CRITICAL"
                    ? "danger"
                    : g.latestSeverity === "HIGH"
                      ? "warning"
                      : "neutral";

                return (
                  <div key={g.correlationId} className="rounded-lg border border-[var(--border)] overflow-hidden">
                    <button
                      type="button"
                      className="w-full px-3 py-3 flex items-start justify-between gap-4 text-left"
                      onClick={() =>
                        setExpandedCorrelation((prev) => ({
                          ...prev,
                          [g.correlationId]: !prev[g.correlationId],
                        }))
                      }
                      aria-expanded={isExpanded}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {g.latestSeverity ? (
                            <div className={g.isCritical ? "criticalHighlight inline-flex" : ""}>
                              <Badge tone={tone as "danger" | "warning" | "neutral"}>{g.latestSeverity}</Badge>
                            </div>
                          ) : null}
                          <div className="text-sm font-semibold break-all">
                            <code>{g.correlationId}</code>
                          </div>
                        </div>
                        <div className="mt-1 text-xs text-[var(--muted)]">
                          {g.items.length} alerts · Latest: {g.latestHeadline}
                        </div>
                      </div>
                      <div className="shrink-0 text-xs text-[var(--muted)]">
                        {isExpanded ? "Hide" : "Show"} details
                      </div>
                    </button>

                    <div className={`accordionOuter ${isExpanded ? "accordionOpen" : ""}`}>
                      <div className="p-3">
                        <Table>
                          <thead>
                            <tr>
                              <th>Time</th>
                              <th>Severity</th>
                              <th>Action</th>
                              <th>Correlation</th>
                              <th>Summary</th>
                            </tr>
                          </thead>
                          <tbody>
                            {g.items.map((a) => {
                              const sev = a.severity || a.metadata?.severity || "";
                              const isCritical = sev === "CRITICAL";
                              const summary = renderAlertSummary(a);
                              const correlation = a.correlation_id || a.metadata?.correlation_id || "—";
                              const innerTone =
                                sev === "CRITICAL" ? "danger" : sev === "HIGH" ? "warning" : "neutral";

                              return (
                                <tr
                                  key={a.id}
                                  style={
                                    isCritical
                                      ? { background: "rgba(239,68,68,0.06)" }
                                      : undefined
                                  }
                                >
                                  <td>{toDisplayDateTime(a.created_at)}</td>
                                  <td>
                                    {sev ? (
                                      <Badge tone={innerTone as "danger" | "warning" | "neutral"}>{sev}</Badge>
                                    ) : (
                                      "—"
                                    )}
                                  </td>
                                  <td>{a.action}</td>
                                  <td>
                                    <code className="text-xs">{correlation}</code>
                                  </td>
                                  <td>
                                    <div
                                      style={isCritical ? { fontWeight: 800, color: "#dc2626" } : undefined}
                                    >
                                      {summary.headline}
                                    </div>
                                    {summary.details && Object.keys(summary.details).length > 0 && (
                                      <div className="mt-1 text-xs text-slate-600">
                                        {Object.entries(summary.details)
                                          .filter(([, v]) => v !== null && v !== undefined)
                                          .slice(0, 3)
                                          .map(([k, v]) => (
                                            <span key={k} className="mr-2">
                                              <code>{k}</code>: {String(v)}
                                            </span>
                                          ))}
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </Table>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {nextCursor && (
              <div className="mt-4">
                <Button variant="secondary" onClick={() => loadAlerts(true)} disabled={loading}>
                  {loading ? "Loading…" : "Load more"}
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </main>
  );
}
