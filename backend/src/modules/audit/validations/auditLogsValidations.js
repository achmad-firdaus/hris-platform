const { z } = require("zod");
const { AppError } = require("../../../utils/errors");

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .transform((s) => s);

const uuidSchema = z.string().uuid();

const cursorSchema = z.string().min(1).optional();

const listQuerySchema = z.object({
  from_date: dateOnly.optional(),
  to_date: dateOnly.optional(),
  user_id: uuidSchema.optional(),
  action: z.string().max(200).optional(),
  entity_type: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  cursor: cursorSchema,
  include_hash: z.coerce.boolean().optional().default(false),
});

function validateAuditLogQuery(req, _res, next) {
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

module.exports = { validateAuditLogQuery };

