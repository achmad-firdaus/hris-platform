"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useProtected } from "@/contexts/ProtectedContext";
import { apiRequest } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToasts } from "@/components/feedback/ToastProvider";
import { z } from "zod";

const applySchema = z
  .object({
    leave_type: z.enum(["vacation", "sick", "unpaid", "personal"]),
    start_date: z.string().min(1, "Start date required"),
    end_date: z.string().min(1, "End date required"),
    reason: z.string().max(1000).optional().default(""),
  })
  .refine(
    (data) => {
      const start = new Date(data.start_date).getTime();
      const end = new Date(data.end_date).getTime();
      return end >= start;
    },
    { message: "End date must be on or after start date", path: ["end_date"] }
  )
  .refine(
    (data) => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const start = new Date(data.start_date);
      start.setHours(0, 0, 0, 0);
      return start >= today;
    },
    { message: "Start date cannot be in the past", path: ["start_date"] }
  );

type FormState = z.infer<typeof applySchema>;

const defaultForm: FormState = {
  leave_type: "vacation",
  start_date: "",
  end_date: "",
  reason: "",
};

export default function LeaveNewPage() {
  const router = useRouter();
  const { hasPermission } = useProtected();
  const canCreateLeave = hasPermission("leave.create");
  const toasts = useToasts();

  const [form, setForm] = useState<FormState>(defaultForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [attachments, setAttachments] = useState<File[]>([]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setErrors({});
    if (!canCreateLeave) {
      router.push(`/protected/leave`);
      return;
    }
    const parsed = applySchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      parsed.error.issues.forEach((i) => {
        const path = i.path[0] as string;
        if (path && !next[path]) next[path] = i.message;
      });
      setErrors(next);
      return;
    }
    setSubmitting(true);
    try {
      const allowedMime = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
      for (const f of attachments) {
        if (!allowedMime.has(f.type)) {
          toasts.error("Attachment", `Unsupported file type: ${f.type || "unknown"}`);
          setSubmitting(false);
          return;
        }
        if (f.size > 5 * 1024 * 1024) {
          toasts.error("Attachment", `File too large (max 5MB): ${f.name}`);
          setSubmitting(false);
          return;
        }
      }

      const formData = new FormData();
      formData.append("leave_type", parsed.data.leave_type);
      formData.append("start_date", parsed.data.start_date);
      formData.append("end_date", parsed.data.end_date);
      formData.append("reason", parsed.data.reason ?? "");
      for (const f of attachments) formData.append("attachments", f);

      const res = await apiRequest("/api/leave", {
        method: "POST",
        body: formData,
      });
      if (!res.success) {
        toasts.error("Apply leave", res.message);
        setSubmitting(false);
        return;
      }
      toasts.success("Leave requested");
      router.push(`/protected/leave`);
    } catch (err: any) {
      toasts.error("Apply leave", err?.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!canCreateLeave) {
    router.push(`/protected/leave`);
    return null;
  }

  return (
    <main className="p-4 md:p-6">
      <div className="mb-6">
        <h1 className="text-xl font-extrabold text-slate-900 m-0">Apply Leave</h1>
        <p className="text-sm text-[var(--muted)] mt-1">Employee only</p>
      </div>

      <Card title="New leave request" subtitle="Backend validates dates and access rules.">
        <form onSubmit={onSubmit} className="grid gap-4 max-w-md mt-4">
          <div className="field">
            <div className="label">Leave Type</div>
            <select
              className="select"
              value={form.leave_type}
              onChange={(e) =>
                setForm((s) => ({ ...s, leave_type: e.target.value as FormState["leave_type"] }))
              }
            >
              <option value="vacation">Vacation</option>
              <option value="sick">Sick</option>
              <option value="unpaid">Unpaid</option>
              <option value="personal">Personal</option>
            </select>
          </div>
          <div className="field">
            <div className="label">Start Date</div>
            <input
              className="input"
              type="date"
              value={form.start_date}
              onChange={(e) => setForm((s) => ({ ...s, start_date: e.target.value }))}
              required
            />
            {errors.start_date && (
              <p className="text-xs text-[var(--danger)] mt-1">{errors.start_date}</p>
            )}
          </div>
          <div className="field">
            <div className="label">End Date</div>
            <input
              className="input"
              type="date"
              value={form.end_date}
              onChange={(e) => setForm((s) => ({ ...s, end_date: e.target.value }))}
              required
            />
            {errors.end_date && (
              <p className="text-xs text-[var(--danger)] mt-1">{errors.end_date}</p>
            )}
          </div>
          <div className="field">
            <div className="label">Reason (optional)</div>
            <textarea
              className="input min-h-[80px]"
              value={form.reason}
              onChange={(e) => setForm((s) => ({ ...s, reason: e.target.value }))}
              maxLength={1000}
              rows={3}
            />
          </div>

          <div className="field">
            <div className="label">Attachment (optional)</div>
            <input
              className="input"
              type="file"
              accept="image/*,application/pdf"
              multiple
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                setAttachments(files);
              }}
            />
            <p className="text-xs text-[var(--muted)] mt-1">
              Allowed: images (jpg/png/webp) or PDF. Max 5MB each.
            </p>
          </div>

          <div className="flex gap-2">
            <Button variant="primary" type="submit" disabled={submitting}>
              {submitting ? "Submitting…" : "Submit Leave"}
            </Button>
            <Button
              variant="secondary"
              type="button"
              onClick={() => router.push(`/protected/leave`)}
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </main>
  );
}
