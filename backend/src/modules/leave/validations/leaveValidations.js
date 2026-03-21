const { z } = require("zod");
const { AppError } = require("../../../utils/errors");
const { sanitizeText } = require("../../../utils/sanitize");

const leaveTypeSchema = z.enum(["vacation", "sick", "unpaid", "personal"]);
const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
function toIsoDate(d) {
  // Keep date-only strings as-is to avoid timezone shifts.
  if (typeof d === "string") return d;
  const dd = new Date(d);
  return `${dd.getUTCFullYear()}-${String(dd.getUTCMonth() + 1).padStart(2, "0")}-${String(dd.getUTCDate()).padStart(2, "0")}`;
}

const applyLeaveSchema = z
  .object({
    leave_type: leaveTypeSchema,
    start_date: dateOnlySchema,
    end_date: dateOnlySchema,
    reason: z.string().max(1000).optional().default(""),
  })
  .superRefine((data, ctx) => {
    const startIso = toIsoDate(data.start_date);
    const endIso = toIsoDate(data.end_date);

    // end date can be the same as start date (single-day leave).
    if (startIso > endIso) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end_date"],
        message: "end_date must be on or after start_date",
      });
    }

    // Optional rule: cannot apply in the past
    const todayIso = new Date();
    todayIso.setHours(0, 0, 0, 0);
    const today = todayIso.toISOString().slice(0, 10);
    if (startIso < today) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["start_date"],
        message: "start_date cannot be in the past",
      });
    }

  });

const leaveIdParamsSchema = z.object({ id: z.string().uuid() });
const attachmentIdParamsSchema = z.object({ attachmentId: z.string().uuid() });
const divisionParamsSchema = z.object({ divisionId: z.string().uuid() });
const approvalConfigStepSchema = z.object({
  step_order: z.number().int().min(1),
  approver_user_id: z.string().uuid(),
});
const upsertApprovalConfigSchema = z
  .object({
    name: z.string().min(1).max(200),
    steps: z.array(approvalConfigStepSchema).min(1, "At least one step is required"),
  })
  .superRefine((data, ctx) => {
    const sorted = [...data.steps].sort((a, b) => a.step_order - b.step_order);
    for (let i = 0; i < sorted.length; i += 1) {
      if (sorted[i].step_order !== i + 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["steps"],
          message: "step_order must be sequential starting from 1",
        });
        break;
      }
    }

    const seen = new Set();
    for (const step of data.steps) {
      if (seen.has(step.approver_user_id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["steps"],
          message: "duplicate approver is not allowed",
        });
        break;
      }
      seen.add(step.approver_user_id);
    }
  });

const historyQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
});

function validateApplyLeaveBody(req, _res, next) {
  const parsed = applyLeaveSchema.safeParse(req.body);
  if (!parsed.success) {
    return next(
      new AppError({
        message: "Invalid request body",
        statusCode: 400,
        error_code: "INVALID_BODY",
        details: { issues: parsed.error.issues },
      })
    );
  }

  const clean = parsed.data;
  req.validatedBody = {
    leave_type: clean.leave_type,
    start_date: toIsoDate(clean.start_date),
    end_date: toIsoDate(clean.end_date),
    reason: sanitizeText(clean.reason ?? "", { maxLen: 1000 }),
  };
  return next();
}

function validateLeaveIdParams(req, _res, next) {
  const parsed = leaveIdParamsSchema.safeParse(req.params);
  if (!parsed.success) {
    return next(
      new AppError({
        message: "Invalid request parameters",
        statusCode: 400,
        error_code: "INVALID_PARAMS",
        details: { issues: parsed.error.issues },
      })
    );
  }
  return next();
}

function validateAttachmentIdParams(req, _res, next) {
  const parsed = attachmentIdParamsSchema.safeParse(req.params);
  if (!parsed.success) {
    return next(
      new AppError({
        message: "Invalid request parameters",
        statusCode: 400,
        error_code: "INVALID_PARAMS",
        details: { issues: parsed.error.issues },
      })
    );
  }
  return next();
}

function validateHistoryQuery(req, _res, next) {
  const parsed = historyQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return next(
      new AppError({
        message: "Invalid request parameters",
        statusCode: 400,
        error_code: "INVALID_PARAMS",
        details: { issues: parsed.error.issues },
      })
    );
  }
  req.validatedQuery = parsed.data;
  return next();
}

function validateDivisionParams(req, _res, next) {
  const parsed = divisionParamsSchema.safeParse(req.params);
  if (!parsed.success) {
    return next(
      new AppError({
        message: "Invalid request parameters",
        statusCode: 400,
        error_code: "INVALID_PARAMS",
        details: { issues: parsed.error.issues },
      })
    );
  }
  return next();
}

function validateUpsertApprovalConfigBody(req, _res, next) {
  const parsed = upsertApprovalConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    return next(
      new AppError({
        message: "Invalid request body",
        statusCode: 400,
        error_code: "INVALID_BODY",
        details: { issues: parsed.error.issues },
      })
    );
  }
  req.validatedBody = {
    name: sanitizeText(parsed.data.name, { maxLen: 200 }),
    steps: parsed.data.steps
      .map((s) => ({ step_order: s.step_order, approver_user_id: s.approver_user_id }))
      .sort((a, b) => a.step_order - b.step_order),
  };
  return next();
}

module.exports = {
  validateApplyLeaveBody,
  validateLeaveIdParams,
  validateAttachmentIdParams,
  validateHistoryQuery,
  validateDivisionParams,
  validateUpsertApprovalConfigBody,
};

