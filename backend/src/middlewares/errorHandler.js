const { AppError } = require("../utils/errors");

function errorHandler(err, _req, res, _next) {
  // Centralized error response: do not leak internals.
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      error_code: err.error_code,
      details: err.details,
    });
  }

  // For unexpected errors, return a generic response.
  return res.status(500).json({
    success: false,
    message: "Internal server error",
    error_code: "INTERNAL_ERROR",
    details: {},
  });
}

module.exports = { errorHandler };

