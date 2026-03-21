const { z } = require("zod");
const { AppError } = require("../../../utils/errors");

const querySchema = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(10),
});

function validateDashboardQuery(req, _res, next) {
  const parsed = querySchema.safeParse(req.query);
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

module.exports = {
  validateDashboardQuery,
};
