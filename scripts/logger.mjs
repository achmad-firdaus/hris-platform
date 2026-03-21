import pino from "pino";

// Structured logger for repository scripts (smoke tests, utilities).
// Uses the same redaction philosophy as the backend logger.
export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "req.body.password",
      "req.body.refreshToken",
      "req.body.token",
      "password",
      "password_hash",
      "JWT_SECRET",
      "REFRESH_TOKEN_SECRET",
    ],
    remove: true,
  },
});

