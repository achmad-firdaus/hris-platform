const bcrypt = require("bcrypt");
const logger = require("../../../utils/logger");
const { AppError } = require("../../../utils/errors");
const { signAccessToken } = require("../../../utils/jwt");
const {
  generateRefreshTokenRaw,
  hashRefreshToken,
  refreshTtlMs,
} = require("../../../utils/refreshTokens");

const authRepository = require("../repositories/authRepository");
const { logAuditAsync } = require("../../../utils/auditLogger");
const { isStrongPassword } = require("../../../utils/passwordPolicy");

const SALT_ROUNDS = 12;
const DUMMY_PASSWORD = "hris_dummy_password";

// Precompute a dummy bcrypt hash to reduce timing differences.
const dummyPasswordHashPromise = bcrypt.hash(DUMMY_PASSWORD, SALT_ROUNDS);

function invalidCredentialsError() {
  return new AppError({
    message: "Invalid credentials",
    statusCode: 401,
    error_code: "INVALID_CREDENTIALS",
  });
}

async function register({ _email, _password }) {
  // Registration is intentionally disabled in this internal system.
  throw new AppError({
    message: "Registration is disabled. Please contact your administrator.",
    statusCode: 403,
    error_code: "REGISTRATION_DISABLED",
  });
}

async function login({ email, password, ip }) {
  const emailLower = email.trim().toLowerCase();

  const candidates = await authRepository.findAuthUsersByEmailAcrossTenants({ emailLower });
  const dummyHash = await dummyPasswordHashPromise;

  const matching = [];
  for (const c of candidates) {
    const ok = await bcrypt.compare(password, c?.password_hash || dummyHash);
    if (ok && c.is_active) matching.push(c);
  }

  // If multiple users share this email/password, treat as invalid.
  const user = matching.length === 1 ? matching[0] : null;
  if (!user) {
    logger.warn({ event: "auth_login_failed", ip }, "Login failed");
    logAuditAsync({
      actorUserId: candidates?.[0]?.id || null,
      action: "auth_login_failed",
      entityType: "auth_user",
      entityId: candidates?.[0]?.id || null,
      metadata: {},
      request: { ip, userAgent: null },
    });
    throw invalidCredentialsError();
  }

  if (!user.role_id) {
    logger.warn(
      { event: "auth_login_missing_role_id", authUserId: user.id, ip },
      "Login rejected because role_id is missing"
    );
    throw new AppError({
      message: "Invalid credentials",
      statusCode: 401,
      error_code: "INVALID_CREDENTIALS",
    });
  }

  // Login is a session boundary: revoke older refresh tokens.
  await authRepository.revokeActiveRefreshTokensForUser({ authUserId: user.id });

  const tokenRaw = generateRefreshTokenRaw();
  const tokenHash = hashRefreshToken(tokenRaw);
  const expiresAt = new Date(Date.now() + refreshTtlMs());

  const refreshTokenId = await authRepository.insertRefreshToken({
    authUserId: user.id,
    tokenHash,
    expiresAt,
  });

  logger.info(
    { event: "auth_login_success", authUserId: user.id, refreshTokenId },
    "Login success"
  );
  logAuditAsync({
    actorUserId: user.id,
    action: "auth_login_success",
    entityType: "auth_user",
    entityId: user.id,
    metadata: {},
    request: { ip, userAgent: null },
  });

  const accessToken = signAccessToken({
    authUserId: user.id,
    roleId: user.role_id,
  });
  return { accessToken, refreshTokenRaw: tokenRaw, refreshExpiresAt: expiresAt };
}

async function refresh({ refreshTokenRaw, ip }) {
  if (!refreshTokenRaw || typeof refreshTokenRaw !== "string") {
    logger.warn({ event: "auth_refresh_missing", ip }, "Refresh token missing");
    throw invalidCredentialsError();
  }

  const tokenHash = hashRefreshToken(refreshTokenRaw);

  const valid = await authRepository.findValidRefreshTokenByTokenHash({ tokenHash });
  if (!valid) {
    logger.warn({ event: "auth_refresh_invalid", ip }, "Refresh token invalid");
    throw invalidCredentialsError();
  }

  if (!valid.role_id) {
    logger.warn(
      { event: "auth_refresh_missing_role_id", authUserId: valid.auth_user_id, ip },
      "Refresh rejected because role_id is missing"
    );
    throw invalidCredentialsError();
  }

  // Rotation: insert new refresh token first, then revoke old one.
  const nextRaw = generateRefreshTokenRaw();
  const nextHash = hashRefreshToken(nextRaw);
  const expiresAt = new Date(Date.now() + refreshTtlMs());

  const nextId = await authRepository.insertRefreshToken({
    authUserId: valid.auth_user_id,
    tokenHash: nextHash,
    expiresAt,
  });

  await authRepository.revokeRefreshTokenWithReplacement({
    refreshTokenId: valid.refresh_token_id,
    replacedByTokenId: nextId,
  });

  const accessToken = signAccessToken({
    authUserId: valid.auth_user_id,
    roleId: valid.role_id,
  });

  logAuditAsync({
    actorUserId: valid.auth_user_id,
    action: "auth_refreshed",
    entityType: "auth_user",
    entityId: valid.auth_user_id,
    metadata: {},
    request: { ip, userAgent: null },
  });

  return { accessToken, refreshTokenRaw: nextRaw, refreshExpiresAt: expiresAt };
}

async function logout({ refreshTokenRaw }) {
  if (!refreshTokenRaw || typeof refreshTokenRaw !== "string") return;

  const tokenHash = hashRefreshToken(refreshTokenRaw);
  const found = await authRepository.findRefreshTokenByTokenHash({ tokenHash });
  if (!found) return;

  const refreshTokenId = found.refresh_token_id;

  await authRepository.revokeRefreshToken({ refreshTokenId });

  logAuditAsync({
    actorUserId: null,
    action: "auth_logout",
    entityType: "auth",
    entityId: null,
    metadata: {},
    request: { ip: null, userAgent: null },
  });
  return;
}

async function changePassword({ authUserId, oldPassword, newPassword, ip }) {
  if (!isStrongPassword(newPassword)) {
    throw new AppError({
      message: "New password must be at least 8 chars and include uppercase, lowercase, and number",
      statusCode: 400,
      error_code: "WEAK_PASSWORD",
    });
  }

  const user = await authRepository.getAuthUserById({ authUserId });
  if (!user || !user.is_active) throw invalidCredentialsError();

  const oldOk = await bcrypt.compare(oldPassword, user.password_hash || "");
  if (!oldOk) throw invalidCredentialsError();

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await authRepository.updatePasswordByAuthUserId({
    authUserId,
    passwordHash,
    mustChangePassword: false,
  });
  await authRepository.revokeActiveRefreshTokensForUser({ authUserId });

  logAuditAsync({
    actorUserId: authUserId,
    action: "password_changed",
    entityType: "auth_user",
    entityId: authUserId,
    metadata: {},
    request: { ip, userAgent: null },
  });
}

module.exports = { register, login, refresh, logout, changePassword };

