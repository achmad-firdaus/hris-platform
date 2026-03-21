"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { usePagePermission, useProtected } from "@/contexts/ProtectedContext";
import { apiRequest } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Table } from "@/components/ui/Table";
import { CardSkeleton, Skeleton, TableRowSkeleton } from "@/components/ui/Skeleton";
import { toDisplayDateTime } from "@/lib/dateTime";

const LazyDashboardCharts = React.lazy(() =>
  import("@/components/dashboard/DashboardCharts").then((mod) => ({ default: mod.DashboardCharts }))
);
const LazyLeaveCalendar = React.lazy(() =>
  import("@/components/dashboard/LeaveCalendar").then((mod) => ({ default: mod.LeaveCalendar }))
);

type CardItem = { key: string; label: string; value: number; tone: "neutral" | "success" | "warning" | "danger" };

function renderApprovalFlow(approvals: any[]) {
  if (!Array.isArray(approvals) || approvals.length === 0) return <span className="text-[var(--muted)]">—</span>;

  const ordered = approvals
    .slice()
    .sort((a, b) => Number(a.step_order) - Number(b.step_order))
    .filter((x) => x && x.step_order !== undefined);

  const currentPending = ordered
    .filter((x) => String(x.status || "").toLowerCase() === "pending")
    .reduce<number | null>((min, x) => {
      const v = Number(x.step_order);
      if (!Number.isFinite(v)) return min;
      if (min === null) return v;
      return Math.min(min, v);
    }, null);

  return (
    <div className="grid gap-1">
      {ordered.map((row) => {
        const stepOrder = Number(row.step_order);
        const approverName = row.approver_name || row.approver_user_id || "Unknown";
        const status = String(row.status || "").toLowerCase();
        const isLocked = status === "pending" && currentPending !== null && stepOrder !== currentPending;

        const tone =
          status === "approved"
            ? "success"
            : status === "rejected"
              ? "danger"
              : status === "pending"
                ? "warning"
                : "neutral";

        return (
          <div key={`${row.step_order}-${row.approver_user_id}`} className="text-xs">
            Step {row.step_order} → {approverName} →{" "}
            {isLocked ? (
              <span className="text-[var(--muted)]">Locked</span>
            ) : (
              <Badge tone={tone}>{status}</Badge>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function DashboardPage() {
  const canViewPage = usePagePermission("leave.read");
  const { role } = useProtected();
  const isEmployee = String(role || "").toLowerCase() === "employee";
  const now = new Date();

  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [loading, setLoading] = useState(true);

  const [cards, setCards] = useState<CardItem[]>([]);
  const [insights, setInsights] = useState<any>(null);
  const [leaveList, setLeaveList] = useState<any[]>([]);
  const [totalRows, setTotalRows] = useState(0);
  const [stats, setStats] = useState<any>(null);
  const [divisions, setDivisions] = useState<any[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<any[]>([]);

  const totalPages = Math.max(1, Math.ceil(totalRows / limit));

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      const query = new URLSearchParams({
        month: String(month),
        year: String(year),
        page: String(page),
        limit: String(limit),
      });

      const [summaryRes, listRes, statsRes, divisionsRes, calendarRes] = await Promise.all([
        apiRequest<any>(`/api/dashboard/summary?${query.toString()}`),
        apiRequest<any>(`/api/dashboard/leave-list?${query.toString()}`),
        apiRequest<any>(`/api/dashboard/leave-stats?${query.toString()}`),
        apiRequest<any>("/api/dashboard/divisions"),
        apiRequest<any>(`/api/dashboard/calendar?${query.toString()}`),
      ]);

      if (cancelled) return;
      setCards(summaryRes.data?.cards ?? []);
      setInsights(summaryRes.data?.insights ?? null);
      setLeaveList(listRes.data?.records ?? []);
      setTotalRows(Number(listRes.data?.total ?? 0));
      setStats(statsRes.data ?? null);
      setDivisions(divisionsRes.data?.records ?? []);
      setCalendarEvents(calendarRes.data?.records ?? []);
      setLoading(false);
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [month, year, page, limit]);

  const years = useMemo(() => {
    const current = new Date().getFullYear();
    return [current - 2, current - 1, current, current + 1];
  }, []);

  if (!canViewPage) return null;

  return (
    <main className="space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold m-0">HRIS Dashboard</h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            {isEmployee ? "Self view" : "Global view"} - analytics, approvals, and leave trends
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            className="select"
            value={String(month)}
            onChange={(e) => {
              setMonth(Number(e.target.value));
              setPage(1);
            }}
          >
            {Array.from({ length: 12 }).map((_, idx) => (
              <option key={idx + 1} value={idx + 1}>
                {idx + 1}
              </option>
            ))}
          </select>
          <select
            className="select"
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              setPage(1);
            }}
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {loading
          ? [1, 2, 3].map((x) => <CardSkeleton key={x} />)
          : cards.map((card) => (
              <Card key={card.key} title={card.label}>
                <div className="flex items-end justify-between">
                  <div className="text-3xl font-bold">{card.value}</div>
                  <Badge tone={card.tone}>{card.key}</Badge>
                </div>
              </Card>
            ))}
      </section>

      <section>
        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
          <LazyDashboardCharts
            growth={stats?.growth ?? []}
            statusOverview={stats?.status_overview ?? { approved: 0, rejected: 0, pending: 0 }}
            divisionDistribution={stats?.division_distribution ?? []}
          />
        </Suspense>
      </section>

      {!isEmployee ? (
        <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Card title="Division Overview" subtitle="Headcount and approval responsible">
            {loading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <div className="space-y-3">
                {divisions.map((div) => (
                  <div key={div.division_id} className="border border-[var(--border)] rounded-xl p-3">
                    <div className="font-semibold">{div.division_name}</div>
                    <div className="text-sm text-[var(--muted)]">Total employees: {div.total_employees}</div>
                    <div className="text-sm mt-1">
                      Employees:{" "}
                      {(div.employees || [])
                        .map((e: any) => e.employee_name)
                        .filter(Boolean)
                        .join(", ") || "No employees"}
                    </div>
                    <div className="text-sm mt-1">
                      Approvers:{" "}
                      {(div.approval_responsibles || [])
                        .map((a: any) => a.name || a.role)
                        .filter(Boolean)
                        .join(", ") || "Not configured"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Insights" subtitle="Top leave behavior and trends">
            {loading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <div className="space-y-2 text-sm">
                <div>
                  Top employees:{" "}
                  {(insights?.topEmployees || [])
                    .map((e: any) => `${e.employee_name} (${e.total_leave})`)
                    .join(", ") || "No data"}
                </div>
                <div>
                  Highest leave division:{" "}
                  {insights?.highestDivision
                    ? `${insights.highestDivision.division_name} (${insights.highestDivision.total_leave})`
                    : "No data"}
                </div>
                <div>Average leave per employee: {insights?.averageLeavePerEmployee ?? 0}</div>
                <div>
                  Monthly trends:{" "}
                  {(insights?.monthlyTrend || [])
                    .map((t: any) => `${t.month_key}: ${t.total_leave}`)
                    .join(" | ") || "No data"}
                </div>
              </div>
            )}
          </Card>
        </section>
      ) : null}

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Card title={isEmployee ? "Personal Leave History" : "Leave List"} subtitle="Paginated detail table">
          <Table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Division</th>
                <th>Type</th>
                <th>Reason</th>
                <th>Start</th>
                <th>End</th>
                <th>Status</th>
                <th>Approval Flow</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => <TableRowSkeleton key={idx} cols={8} />)
              ) : leaveList.length ? (
                leaveList.map((row) => (
                  <tr key={row.id}>
                    <td>{`${row.first_name || ""} ${row.last_name || ""}`.trim() || "-"}</td>
                    <td>{row.division_name || "Unassigned"}</td>
                    <td>{row.leave_type}</td>
                    <td>{row.reason || "-"}</td>
                    <td>{toDisplayDateTime(row.start_date)}</td>
                    <td>{toDisplayDateTime(row.end_date)}</td>
                    <td>
                      <Badge
                        tone={
                          row.status === "approved"
                            ? "success"
                            : row.status === "rejected"
                              ? "danger"
                              : row.status === "pending"
                                ? "warning"
                                : "neutral"
                        }
                      >
                        {row.status}
                      </Badge>
                    </td>
                    <td>{renderApprovalFlow(row.approvals)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="text-center text-[var(--muted)]">
                    No leave requests found for selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </Table>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-sm text-[var(--muted)]">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>

        <Card
          title="Calendar View"
          subtitle={isEmployee ? "Your leave schedule" : "Team leave schedule"}
        >
          <Suspense fallback={<Skeleton className="h-72 w-full" />}>
            <LazyLeaveCalendar events={calendarEvents} month={month} year={year} />
          </Suspense>
        </Card>
      </section>
    </main>
  );
}

