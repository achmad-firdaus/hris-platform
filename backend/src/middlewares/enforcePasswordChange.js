const { AppError } = require("../utils/errors");

function enforcePasswordChange(req, _res, next) {
  if (!req.authUserId) {
    return next(
      new AppError({
        message: "Unauthorized",
        statusCode: 401,
        error_code: "UNAUTHORIZED",
      })
    );
  }

  if (req.mustChangePassword) {
    return next(
      new AppError({
        message: "Password change required",
        statusCode: 403,
        error_code: "PASSWORD_CHANGE_REQUIRED",
      })
    );
  }

  return next();
}

module.exports = { enforcePasswordChange };

