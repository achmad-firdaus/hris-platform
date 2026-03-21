const { z } = require("zod");
const { AppError } = require("../../../utils/errors");

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .transform((s) => s);

const uuidSchema = z.string().uuid();

const severityEnum = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

const cursorSchema = z.string().min(1).optional();

const listAlertsSchema = z.object({
  severity: severityEnum.optional(),
  from_date: dateOnly.optional(),
  to_date: dateOnly.optional(),
  pattern: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  cursor: cursorSchema,
});

function validateSecurityAlertsQuery(req, _res, next) {
  const parsed = listAlertsSchema.safeParse(req.query);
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
  next();
}

module.exports = { validateSecurityAlertsQuery, severityEnum, uuidSchema };

