"use client";

import React, { useMemo, useState } from "react";
import { toDisplayDateTime } from "@/lib/dateTime";

type CalendarEvent = {
  id: string;
  employee_name: string;
  leave_type: string;
  reason?: string | null;
  status: string;
  start_date: string;
  end_date: string;
};

function formatDate(input: Date) {
  // Create a YYYY-MM-DD string in LOCAL time to match backend date-only fields.
  const yyyy = input.getFullYear();
  const mm = String(input.getMonth() + 1).padStart(2, "0");
  const dd = String(input.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function leaveStatusKey(status: string | undefined | null) {
  return String(status ?? "").toLowerCase();
}

export function LeaveCalendar({
  events,
  month,
  year,
}: {
  events: CalendarEvent[];
  month: number | "all";
  year: number;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  function buildMonthCells(targetMonth: number) {
    const firstDay = new Date(year, targetMonth - 1, 1);
    const lastDay = new Date(year, targetMonth, 0);
    const startWeekday = firstDay.getDay();
    const totalDays = lastDay.getDate();

    const calendarCells: Array<{ date: Date | null; events: CalendarEvent[] }> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      calendarCells.push({ date: null, events: [] });
    }

    for (let day = 1; day <= totalDays; day += 1) {
      const current = new Date(year, targetMonth - 1, day);
      const dateKey = formatDate(current);
      const dayEvents = events.filter((event) => {
        // Use YYYY-MM-DD string range comparison to avoid timezone drift in date cells.
        return dateKey >= event.start_date && dateKey <= event.end_date;
      });
      calendarCells.push({ date: current, events: dayEvents });
    }
    return calendarCells;
  }

  const cells = useMemo(() => {
    if (month === "all") return [];
    return buildMonthCells(month);
  }, [events, month, year]);

  const yearly = useMemo(() => {
    if (month !== "all") return [];
    return Array.from({ length: 12 }).map((_, idx) => {
      const monthNo = idx + 1;
      return {
        monthNo,
        label: new Date(year, idx, 1).toLocaleString("en-US", { month: "short" }),
        cells: buildMonthCells(monthNo),
      };
    });
  }, [events, month, year]);

  const selectedEvents = useMemo(() => {
    if (!selectedDate) return [];
    return events.filter((event) => selectedDate >= event.start_date && selectedDate <= event.end_date);
  }, [events, selectedDate]);

  const selectedDateMeta = useMemo(() => {
    if (!selectedDate) return null;
    const approved = events.filter(
      (event) =>
        selectedDate >= event.start_date && selectedDate <= event.end_date && leaveStatusKey(event.status) === "approved"
    ).length;
    const pending = events.filter(
      (event) =>
        selectedDate >= event.start_date && selectedDate <= event.end_date && leaveStatusKey(event.status) === "pending"
    ).length;
    const rejected = events.filter(
      (event) =>
        selectedDate >= event.start_date && selectedDate <= event.end_date && leaveStatusKey(event.status) === "rejected"
    ).length;
    return { approved, pending, rejected };
  }, [events, selectedDate]);

  function renderSelectedPanel() {
    return selectedDate ? (
      <div className="border border-[var(--border)] rounded-xl p-3 bg-white">
        <div className="font-semibold mb-2">
          Leave on {toDisplayDateTime(selectedDate)}
          {selectedDateMeta ? (
            <span className="ml-2 text-sm text-[var(--muted)]">
              (Approved: {selectedDateMeta.approved} · Pending: {selectedDateMeta.pending} · Rejected: {selectedDateMeta.rejected})
            </span>
          ) : null}
        </div>
        {selectedEvents.length === 0 ? (
          <div className="text-sm text-[var(--muted)]">No leave records on this date.</div>
        ) : (
          <div className="space-y-2">
            {selectedEvents.map((event) => (
              <div
                key={`${event.id}-${event.employee_name}-${selectedDate}`}
                className="text-sm border-b border-[var(--border)] pb-2 last:border-0"
              >
                <div className="font-medium">{event.employee_name}</div>
                <div className="text-[var(--muted)]">
                  Type: <span className="font-medium">{event.leave_type}</span>
                </div>
                <div className="text-[var(--muted)]">
                  Status: <span className="font-medium">{event.status}</span>
                </div>
                <div className="text-[var(--muted)]">
                  Reason: <span className="font-medium">{event.reason?.trim() || "-"}</span>
                </div>
                <div className="text-[var(--muted)]">
                  Leave until: <span className="font-medium">{toDisplayDateTime(event.end_date)}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    ) : (
      <div className="text-sm text-[var(--muted)]">
        Click any date to see who is on leave, status, reason, and leave end date.
      </div>
    );
  }

  if (month === "all") {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--muted)]">Legend:</span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-500" />
            Date has leave
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Approved
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Pending
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-500" />
            Rejected
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {yearly.map((m) => (
            <div key={m.monthNo} className="border border-[var(--border)] rounded-xl p-2 bg-white">
              <div className="font-semibold mb-2 px-1">{m.label}</div>
              <div className="grid grid-cols-7 gap-1 text-[10px]">
                {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                  <div key={`${m.monthNo}-${d}-${i}`} className="font-semibold text-[var(--muted)] text-center">
                    {d}
                  </div>
                ))}
                {m.cells.map((cell, idx) => (
                  (() => {
                    const approvedCount = cell.events.filter((event) => leaveStatusKey(event.status) === "approved").length;
                    const pendingCount = cell.events.filter((event) => leaveStatusKey(event.status) === "pending").length;
                    const rejectedCount = cell.events.filter((event) => leaveStatusKey(event.status) === "rejected").length;
                    return (
                      <button
                        key={`${m.monthNo}-${idx}`}
                        type="button"
                        className={`border rounded p-1 text-center ${cell.events.length ? "border-amber-200" : "border-[var(--border)]"}`}
                        onClick={() => {
                          if (!cell.date) return;
                          setSelectedDate(formatDate(cell.date));
                        }}
                      >
                        {cell.date ? (
                          <div className="flex flex-col items-center leading-tight">
                            <span>{cell.date.getDate()}</span>
                            {cell.events.length > 0 ? (
                              <span className="inline-flex items-center gap-1 mt-0.5">
                                <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                                {approvedCount > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> : null}
                                {pendingCount > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> : null}
                                {rejectedCount > 0 ? <span className="h-1.5 w-1.5 rounded-full bg-red-500" /> : null}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          ""
                        )}
                      </button>
                    );
                  })()
                ))}
              </div>
            </div>
          ))}
        </div>
        {renderSelectedPanel()}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--muted)]">Legend:</span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-500" />
            Date has leave
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Approved
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Pending
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-500" />
            Rejected
          </span>
      </div>
      <div className="grid grid-cols-7 gap-2 text-xs">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <div key={d} className="font-semibold text-[var(--muted)] px-2">
            {d}
          </div>
        ))}
        {cells.map((cell, idx) => {
          const approvedCount = cell.events.filter((event) => leaveStatusKey(event.status) === "approved").length;
          const pendingCount = cell.events.filter((event) => leaveStatusKey(event.status) === "pending").length;
          const rejectedCount = cell.events.filter((event) => leaveStatusKey(event.status) === "rejected").length;
          return (
          <button
            key={idx}
            type="button"
            className="border border-[var(--border)] rounded-lg min-h-20 p-2 bg-white text-left"
            onClick={() => {
              if (!cell.date) return;
              setSelectedDate(formatDate(cell.date));
            }}
          >
            {cell.date ? (
              <>
                <div className="flex items-center justify-between mb-1">
                  <div className="font-semibold">{cell.date.getDate()}</div>
                  {cell.events.length > 0 ? (
                    <span className="inline-flex items-center gap-1" title="Leave exists on this date">
                      <span className="h-2 w-2 rounded-full bg-sky-500" />
                      {approvedCount > 0 ? <span className="h-2 w-2 rounded-full bg-emerald-500" title="Approved leave exists" /> : null}
                      {pendingCount > 0 ? <span className="h-2 w-2 rounded-full bg-amber-500" title="Pending leave exists" /> : null}
                      {rejectedCount > 0 ? <span className="h-2 w-2 rounded-full bg-red-500" title="Rejected leave exists" /> : null}
                    </span>
                  ) : (
                    <span className="h-2 w-2" />
                  )}
                </div>
              </>
            ) : null}
          </button>
          );
        })}
      </div>
      {renderSelectedPanel()}
    </div>
  );
}
