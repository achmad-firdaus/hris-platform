const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const env = require("../config/env");
const logger = require("../utils/logger");

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function rateLimitExceededHandler(req, res) {
  logger.warn(
    {
      event: "rate_limit_exceeded",
      userId: req.authUserId || null,
      ip: req.ip || null,
      route: req.originalUrl || req.path || null,
      method: req.method || null,
    },
    "Request blocked by rate limiter"
  );

  return res.status(429).json({
    success: false,
    message: "Too many requests",
    error_code: "RATE_LIMITED",
    details: {},
  });
}

function keyGenerator(req) {
  if (req.authUserId) {
    return String(req.authUserId);
  }

  return ipKeyGenerator(req.ip || "unknown");
}

function createLimiter({ max, windowMs, skip }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    skip,
    handler: rateLimitExceededHandler,
  });
}

const loginLimiter = createLimiter({
  max: env.RATE_LIMIT_LOGIN_MAX,
  windowMs: env.RATE_LIMIT_WINDOW_MS,
});

const refreshLimiter = createLimiter({
  max: env.RATE_LIMIT_REFRESH_MAX,
  windowMs: env.RATE_LIMIT_WINDOW_MS,
});

const writeOperationLimiter = createLimiter({
  max: env.RATE_LIMIT_WRITE_MAX,
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  skip: (req) => !WRITE_METHODS.has(req.method),
});

const sensitiveReadLimiter = createLimiter({
  max: env.RATE_LIMIT_SENSITIVE_GET_MAX,
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  skip: (req) => req.method !== "GET",
});

module.exports = {
  loginLimiter,
  refreshLimiter,
  writeOperationLimiter,
  sensitiveReadLimiter,
};
