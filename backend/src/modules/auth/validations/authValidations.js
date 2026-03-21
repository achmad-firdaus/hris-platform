const { z } = require("zod");
const { AppError } = require("../../../utils/errors");

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const changePasswordSchema = z.object({
  old_password: z.string().min(1),
  new_password: z.string().min(8),
});

function validateRegisterBody(req, _res, next) {
  const parsed = registerSchema.safeParse(req.body);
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
  req.validatedBody = parsed.data;
  return next();
}

function validateLoginBody(req, _res, next) {
  const parsed = loginSchema.safeParse(req.body);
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
  req.validatedBody = parsed.data;
  return next();
}

function validateChangePasswordBody(req, _res, next) {
  const parsed = changePasswordSchema.safeParse(req.body);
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
  req.validatedBody = parsed.data;
  return next();
}

module.exports = { validateRegisterBody, validateLoginBody, validateChangePasswordBody };

