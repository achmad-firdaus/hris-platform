class AppError extends Error {
  constructor({ message, statusCode = 400, error_code = "BAD_REQUEST", details = {} } = {}) {
    super(message);
    this.statusCode = statusCode;
    this.error_code = error_code;
    this.details = details;
  }
}

module.exports = { AppError };

