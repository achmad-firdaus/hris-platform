const { z } = require("zod");
const { AppError } = require("../../../utils/errors");
const { sanitizeText } = require("../../../utils/sanitize");

const divisionIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const upsertDivisionBodySchema = z.object({
  name: z.string().min(1).max(100),
});

function validateDivisionIdParams(req, _res, next) {
  const parsed = divisionIdParamsSchema.safeParse(req.params);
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

function validateUpsertDivisionBody(req, _res, next) {
  const parsed = upsertDivisionBodySchema.safeParse(req.body);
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
    name: sanitizeText(parsed.data.name, { maxLen: 100 }),
  };
  return next();
}

module.exports = {
  validateDivisionIdParams,
  validateUpsertDivisionBody,
};
