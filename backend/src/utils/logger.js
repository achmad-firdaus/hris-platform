const pino = require("pino");

// Structured logger used across the backend.
const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    // Avoid leaking secrets/tokens in logs.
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

module.exports = logger;

