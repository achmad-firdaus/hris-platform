const { verifyAccessToken } = require("../utils/jwt");
const { AppError } = require("../utils/errors");
const logger = require("../utils/logger");

function authenticateAccessToken(req, _res, next) {
  const routePath = req.originalUrl || req.path || null;
  const authHeader = req.header("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : null;

  if (!token) {
    logger.warn(
      { event: "rbac_authenticate_access_token_missing", routePath },
      "Missing bearer token"
    );
    return next(
      new AppError({
        message: "Invalid credentials",
        statusCode: 401,
        error_code: "INVALID_CREDENTIALS",
      })
    );
  }

  try {
    const payload = verifyAccessToken(token);
    const authUserId = payload?.sub || payload?.userId || null;
    const roleId = payload?.roleId ?? payload?.role_id ?? null;
    const role = payload?.role || null;

    if (!authUserId || !roleId) {
      logger.warn(
        {
          event: "rbac_authenticate_access_token_invalid_payload",
          routePath,
          authUserId: authUserId || null,
          roleId,
        },
        "JWT payload missing required fields"
      );
      return next(
        new AppError({
          message: "Invalid credentials",
          statusCode: 401,
          error_code: "INVALID_CREDENTIALS",
        })
      );
    }

    req.authUserId = authUserId;
    req.role = role;
    req.roleId = roleId;
    req.mustChangePassword = payload?.must_change_password === true;

    logger.info(
      {
        event: "rbac_authenticate_access_token_success",
        routePath,
        authUserId: req.authUserId,
        roleId: req.roleId,
        permissions: req.permissions || null,
      },
      "JWT validated and auth context set"
    );
    return next();
  } catch {
    logger.warn(
      { event: "rbac_authenticate_access_token_invalid", routePath },
      "JWT validation failed"
    );
    return next(
      new AppError({
        message: "Invalid credentials",
        statusCode: 401,
        error_code: "INVALID_CREDENTIALS",
      })
    );
  }
}

module.exports = { authenticateAccessToken };

