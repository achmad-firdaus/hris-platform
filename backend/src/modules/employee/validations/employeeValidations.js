const { z } = require("zod");
const { AppError } = require("../../../utils/errors");
const { sanitizeText, normalizePhone } = require("../../../utils/sanitize");
const { isStrongPassword } = require("../../../utils/passwordPolicy");

const employeeIdParamsSchema = z.object({
  id: z.string().uuid(),
});

function validateEmployeeIdParams(req, _res, next) {
  const parsed = employeeIdParamsSchema.safeParse(req.params);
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

const statusSchema = z.enum(["active", "inactive", "terminated"]);

const phoneSchema = z
  .string()
  .transform((v) => normalizePhone(v))
  .refine((v) => /^\+?[1-9]\d{1,14}$/.test(v), "Invalid phone format (expected E.164)");

const joinDateSchema = z
  .coerce.date()
  .refine((d) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dd = new Date(d);
    dd.setHours(0, 0, 0, 0);
    return dd <= today;
  }, "join_date must not be in the future")
  .transform((d) => {
    const dd = new Date(d);
    dd.setHours(0, 0, 0, 0);
    return dd.toISOString().slice(0, 10);
  });

const createEmployeeBodySchema = z.object({
  email: z.string().email(),
  employee_code: z.string().min(1).max(50),
  first_name: z.string().min(1).max(100),
  last_name: z.string().min(1).max(100),
  phone: phoneSchema,
  position: z.string().min(1).max(100),
  department: z.string().min(1).max(100),
  division_id: z.string().uuid("Division is required"),
  join_date: joinDateSchema,
  status: statusSchema.default("active"),
  role_id: z.string().uuid(),
});

const updateEmployeeBodySchema = createEmployeeBodySchema.partial();

function sanitizeEmployeePayload(payload) {
  return {
    ...payload,
    employee_code: payload.employee_code ? sanitizeText(payload.employee_code, { maxLen: 50 }) : payload.employee_code,
    first_name: payload.first_name ? sanitizeText(payload.first_name, { maxLen: 100 }) : payload.first_name,
    last_name: payload.last_name ? sanitizeText(payload.last_name, { maxLen: 100 }) : payload.last_name,
    position: payload.position ? sanitizeText(payload.position, { maxLen: 100 }) : payload.position,
    department: payload.department ? sanitizeText(payload.department, { maxLen: 100 }) : payload.department,
  };
}

function removeUndefinedKeys(payload) {
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
}

function validateCreateEmployeeBody(req, _res, next) {
  const parsed = createEmployeeBodySchema.safeParse(req.body);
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

  req.validatedBody = sanitizeEmployeePayload({
    ...parsed.data,
    email: parsed.data.email.trim().toLowerCase(),
  });
  return next();
}

function validateUpdateEmployeeBody(req, _res, next) {
  const parsed = updateEmployeeBodySchema.safeParse(req.body);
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

  const body = parsed.data;
  req.validatedBody = removeUndefinedKeys(
    sanitizeEmployeePayload({
      ...body,
      email: typeof body.email === "string" ? body.email.trim().toLowerCase() : body.email,
    })
  );
  return next();
}

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

function validateEmployeeListQuery(req, _res, next) {
  const parsed = listQuerySchema.safeParse(req.query);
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

const profileUpdateSchema = z.object({
  email: z.string().email(),
  first_name: z.string().min(1).max(100),
  last_name: z.string().min(1).max(100),
});

function validateUpdateMyProfileBody(req, _res, next) {
  const parsed = profileUpdateSchema.safeParse(req.body);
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
    email: parsed.data.email.trim().toLowerCase(),
    first_name: parsed.data.first_name.trim(),
    last_name: parsed.data.last_name.trim(),
  };
  return next();
}

const resetPasswordBodySchema = z.object({
  new_password: z.string().min(8),
});

function validateResetPasswordBody(req, _res, next) {
  const parsed = resetPasswordBodySchema.safeParse(req.body);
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

  if (!isStrongPassword(parsed.data.new_password)) {
    return next(
      new AppError({
        message: "Password must be at least 8 chars and include uppercase, lowercase, and number",
        statusCode: 400,
        error_code: "WEAK_PASSWORD",
      })
    );
  }

  req.validatedBody = { new_password: parsed.data.new_password };
  return next();
}

/** POST reset-password: omit body or empty new_password → server auto-generates (like create employee). */
function validateOptionalResetPasswordBody(req, _res, next) {
  const raw = req.body?.new_password;
  if (raw === undefined || raw === null || raw === "") {
    req.validatedBody = {};
    return next();
  }
  if (typeof raw !== "string") {
    return next(
      new AppError({
        message: "Invalid request body",
        statusCode: 400,
        error_code: "INVALID_BODY",
        details: {},
      })
    );
  }
  if (!isStrongPassword(raw)) {
    return next(
      new AppError({
        message: "Password must be at least 8 chars and include uppercase, lowercase, and number",
        statusCode: 400,
        error_code: "WEAK_PASSWORD",
      })
    );
  }
  req.validatedBody = { new_password: raw };
  return next();
}

module.exports = {
  validateEmployeeIdParams,
  validateCreateEmployeeBody,
  validateUpdateEmployeeBody,
  validateEmployeeListQuery,
  validateUpdateMyProfileBody,
  validateResetPasswordBody,
  validateOptionalResetPasswordBody,
};

