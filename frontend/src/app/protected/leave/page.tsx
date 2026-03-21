"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { usePagePermission, useProtected } from "@/contexts/ProtectedContext";
import { apiRequest, getApiBaseUrl } from "@/lib/apiClient";
import { getAccessToken } from "@/lib/authState";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table } from "@/components/ui/Table";
import { Modal } from "@/components/ui/Modal";
import { Skeleton, TableRowSkeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { useToasts } from "@/components/feedback/ToastProvider";
import { toDisplayDateTime } from "@/lib/dateTime";

function renderApprovalSteps(approvals: any[]) {
  if (!Array.isArray(approvals) || approvals.length === 0) return "—";
  const currentPending = approvals
    .filter((x) => x.status === "pending")
    .sort((a, b) => Number(a.step_order) - Number(b.step_order))[0]?.step_order;
  return (
    <div className="grid gap-1">
      {approvals
        .slice()
        .sort((a, b) => Number(a.step_order) - Number(b.step_order))
        .map((row) => {
          const isLocked = row.status === "pending" && row.step_order !== currentPending;
          return (
            <div key={`${row.step_order}-${row.approver_user_id}`} className="text-xs">
              Step {row.step_order} → {row.approver_name || row.approver_user_id} →{" "}
              {isLocked ? "Locked" : row.status}
            </div>
          );
        })}
    </div>
  );
}

function renderAttachments(attachments: any[], onView: (attachmentId: string) => void) {
  if (!Array.isArray(attachments) || attachments.length === 0) return <span className="text-[var(--muted)]">—</span>;

  const slice = attachments.slice(0, 2);
  return (
    <div className="space-y-1">
      {slice.map((att) => (
        <div key={att.id} className="flex items-center justify-between gap-3">
          <span className="truncate max-w-[160px]" title={att.original_filename || ""}>
            {att.original_filename || "Attachment"}
          </span>
          <button
            type="button"
            onClick={() => onView(String(att.id))}
            className="text-xs font-semibold text-[var(--primary)] underline whitespace-nowrap"
          >
            View
          </button>
        </div>
      ))}
      {attachments.length > 2 ? <div className="text-xs text-[var(--muted)]">+{attachments.length - 2} more</div> : null}
    </div>
  );
}

export default function LeavePage() {
  const router = useRouter();
  const { hasPermission } = useProtected();
  const canViewPage = usePagePermission(["leave.create", "leave.approve"]);
  const canCreateLeave = hasPermission("leave.create");
  const canApproveLeave = hasPermission("leave.approve");
  const toasts = useToasts();

  const [myLeaves, setMyLeaves] = useState<any[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<any[]>([]);
  const [nonPendingHistory, setNonPendingHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    leaveId: string | null;
    mode: "cancel" | "approve" | "reject";
  }>({ open: false, leaveId: null, mode: "cancel" });
  const [confirming, setConfirming] = useState(false);

  async function viewAttachmentOnline(attachmentId: string) {
    const token = getAccessToken();
    if (!token) {
      toasts.error("Attachment", "Please login again");
      return;
    }

    const res = await fetch(`${getApiBaseUrl()}/api/leave/attachments/${attachmentId}/file`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      credentials: "include",
    });

    if (!res.ok) {
      toasts.error("Attachment", "Unable to open file");
      return;
    }

    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");

    // Avoid keeping the blob URL forever.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function refresh() {
    setError(null);
    try {
      const historyPromise = canCreateLeave
        ? apiRequest<{ records: any[] }>("/api/leave/history", { method: "GET" })
        : null;
      const pendingPromise = canApproveLeave
        ? apiRequest<{ records: any[] }>("/api/leave/pending-approvals", { method: "GET" })
        : null;
      const nonPendingHistoryPromise = canApproveLeave
        ? apiRequest<{ records: any[] }>("/api/leave/non-pending-history", { method: "GET" })
        : null;

      const [historyRes, pendingRes, nonPendingHistoryRes] = await Promise.all([
        historyPromise,
        pendingPromise,
        nonPendingHistoryPromise,
      ]);

      if (historyRes?.success) {
        setMyLeaves(historyRes.data?.records ?? []);
      } else if (historyPromise) {
        throw new Error(historyRes?.message || "Unable to load leave history");
      }

      if (pendingRes?.success) {
        setPendingApprovals(pendingRes.data?.records ?? []);
      } else if (pendingPromise) {
        throw new Error(pendingRes?.message || "Unable to load pending approvals");
      }

      if (nonPendingHistoryRes?.success) {
        setNonPendingHistory(nonPendingHistoryRes.data?.records ?? []);
      } else if (nonPendingHistoryPromise) {
        throw new Error(nonPendingHistoryRes?.message || "Unable to load leave history (non-pending)");
      }
    } catch (e: any) {
      // Keep existing behavior: error is handled by the caller in useEffect.
      throw e;
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        await refresh();
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message || "Access denied");
          toasts.error("Leave", e?.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [canCreateLeave, canApproveLeave]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!canViewPage) {
    return null;
  }

  async function onCancelLeave(leaveId: string) {
    const res = await apiRequest(`/api/leave/${leaveId}/cancel`, { method: "POST" });
    if (!res.success) {
      toasts.error("Cancel leave", res.message);
      return;
    }
    toasts.success("Leave cancelled");
    await refresh();
  }

  async function onApprove(leaveId: string, action: "approve" | "reject") {
    const res = await apiRequest(`/api/leave/${leaveId}/${action}`, { method: "POST" });
    if (!res.success) {
      toasts.error(action === "approve" ? "Approve" : "Reject", res.message);
      return;
    }
    toasts.success(action === "approve" ? "Leave approved" : "Leave rejected");
    await refresh();
  }

  return (
    <main className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 m-0">Leave & Approvals</h1>
          <p className="text-sm text-[var(--muted)] mt-1">Backend-enforced access control</p>
        </div>
        {error && <Badge tone="danger">{error}</Badge>}
      </div>

      <div className="space-y-6">
        {canCreateLeave ? (
          <div className="space-y-6">
            <Card
              title="Leave actions"
              subtitle="Apply and manage your own leave requests."
              right={
                <Button variant="primary" onClick={() => router.push(`/protected/leave/new`)}>
                  Apply Leave
                </Button>
              }
            >
              <p className="text-sm text-[var(--muted)]">
                Pending requests can be cancelled. Approved/rejected requests remain read-only.
              </p>
            </Card>

            <Card title="My Leave History" subtitle="Your leave history">
              {loading ? (
                <Table>
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Start</th>
                      <th>End</th>
                      <th>Status</th>
                      <th>Approval Flow</th>
                      <th>Files</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <TableRowSkeleton key={i} cols={7} />
                    ))}
                  </tbody>
                </Table>
              ) : myLeaves.length === 0 ? (
                <EmptyState
                  title="No leave requests"
                  description="Apply for leave using the button above."
                  action={
                    <Button variant="primary" onClick={() => router.push(`/protected/leave/new`)}>
                      Apply Leave
                    </Button>
                  }
                />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Start</th>
                      <th>End</th>
                      <th>Status</th>
                      <th>Approval Flow</th>
                      <th>Files</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myLeaves.map((l) => (
                      <tr key={l.id}>
                        <td>{l.leave_type}</td>
                        <td>{toDisplayDateTime(l.start_date)}</td>
                        <td>{toDisplayDateTime(l.end_date)}</td>
                        <td>
                          <Badge
                            tone={
                              l.status === "approved"
                                ? "success"
                                : l.status === "rejected"
                                  ? "danger"
                                  : l.status === "pending"
                                    ? "warning"
                                    : "neutral"
                            }
                          >
                            {l.status}
                          </Badge>
                        </td>
                        <td>{renderApprovalSteps(l.approvals)}</td>
                        <td>{renderAttachments(l.attachments, viewAttachmentOnline)}</td>
                        <td>
                          {l.status === "pending" ? (
                            <Button
                              variant="danger"
                              onClick={() =>
                                setConfirmState({ open: true, leaveId: l.id, mode: "cancel" })
                              }
                            >
                              Cancel
                            </Button>
                          ) : (
                            <span className="text-[var(--muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          </div>
        ) : null}

        {canApproveLeave ? (
          <Card title="Pending Approvals" subtitle="Manager/admin decisions are RBAC-gated.">
            {loading ? (
              <Table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Step</th>
                    <th>Approval Flow</th>
                    <th>Files</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <TableRowSkeleton key={i} cols={8} />
                  ))}
                </tbody>
              </Table>
            ) : pendingApprovals.length === 0 ? (
              <EmptyState title="No pending approvals" description="All caught up." />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Step</th>
                    <th>Approval Flow</th>
                    <th>Files</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingApprovals.map((a) => (
                    <tr key={a.leave_request_id}>
                      <td>
                        {a.employee_code} ({a.first_name} {a.last_name})
                      </td>
                      <td>{a.leave_type}</td>
                      <td>{toDisplayDateTime(a.start_date)}</td>
                      <td>{toDisplayDateTime(a.end_date)}</td>
                      <td>
                        <Badge tone="neutral">S{a.step_order}</Badge>
                      </td>
                      <td>{renderApprovalSteps(a.approvals)}</td>
                      <td>{renderAttachments(a.attachments, viewAttachmentOnline)}</td>
                      <td>
                        <div className="flex gap-2 flex-wrap">
                          <Button
                            variant="primary"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                leaveId: a.leave_request_id,
                                mode: "approve",
                              })
                            }
                          >
                            Approve
                          </Button>
                          <Button
                            variant="danger"
                            onClick={() =>
                              setConfirmState({
                                open: true,
                                leaveId: a.leave_request_id,
                                mode: "reject",
                              })
                            }
                          >
                            Reject
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        ) : null}

        {canApproveLeave ? (
          <Card
            title="Leave History (Non-pending)"
            subtitle="All processed requests: approved, rejected, cancelled."
          >
            {loading ? (
              <Table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Status</th>
                    <th>Approval Flow</th>
                    <th>Files</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <TableRowSkeleton key={i} cols={7} />
                  ))}
                </tbody>
              </Table>
            ) : nonPendingHistory.length === 0 ? (
              <EmptyState title="No processed leave requests" description="No non-pending history found." />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Start</th>
                    <th>End</th>
                    <th>Status</th>
                    <th>Approval Flow</th>
                    <th>Files</th>
                  </tr>
                </thead>
                <tbody>
                  {nonPendingHistory.map((l) => (
                    <tr key={l.id}>
                      <td>
                        {l.employee_code} ({l.first_name} {l.last_name})
                      </td>
                      <td>{l.leave_type}</td>
                      <td>{toDisplayDateTime(l.start_date)}</td>
                      <td>{toDisplayDateTime(l.end_date)}</td>
                      <td>
                        <Badge
                          tone={
                            l.status === "approved"
                              ? "success"
                              : l.status === "rejected"
                                ? "danger"
                                : l.status === "pending"
                                  ? "warning"
                                  : "neutral"
                          }
                        >
                          {l.status}
                        </Badge>
                      </td>
                      <td>{renderApprovalSteps(l.approvals)}</td>
                      <td>{renderAttachments(l.attachments, viewAttachmentOnline)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        ) : null}

        {!canCreateLeave && !canApproveLeave ? (
          <EmptyState title="No access" description="Your role has no leave permissions." />
        ) : null}
      </div>

      <Modal
        open={confirmState.open}
        title={
          confirmState.mode === "cancel"
            ? "Cancel leave request"
            : confirmState.mode === "approve"
              ? "Approve leave request"
              : "Reject leave request"
        }
        confirmText={confirming ? "Working…" : "Confirm"}
        tone={confirmState.mode === "reject" || confirmState.mode === "cancel" ? "danger" : "primary"}
        disabledConfirm={confirming}
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
        onConfirm={async () => {
          if (!confirmState.leaveId) return;
          setConfirming(true);
          try {
            if (confirmState.mode === "cancel") {
              await onCancelLeave(confirmState.leaveId);
            } else if (confirmState.mode === "approve") {
              await onApprove(confirmState.leaveId, "approve");
            } else {
              await onApprove(confirmState.leaveId, "reject");
            }
            setConfirmState((s) => ({ ...s, open: false }));
          } finally {
            setConfirming(false);
          }
        }}
      >
        This action is validated and enforced by the backend access control.
      </Modal>
    </main>
  );
}
