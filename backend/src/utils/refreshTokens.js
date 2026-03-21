const crypto = require("crypto");
const env = require("../config/env");

function generateRefreshTokenRaw() {
  // Base64url token string, safe for transport and cookie storage.
  return crypto.randomBytes(64).toString("base64url");
}

function hashRefreshToken(rawToken) {
  // Deterministic hash so we can look up the token by hash.
  // NOTE: This is not bcrypt (which is non-deterministic for lookups).
  const h = crypto.createHmac("sha256", env.REFRESH_TOKEN_SECRET);
  h.update(rawToken);
  return h.digest("hex");
}

function refreshTtlMs() {
  const raw = env.REFRESH_TOKEN_EXPIRES_IN || "30d";

  // Supported values: "Nd" where N is integer (e.g. 7d, 30d).
  const m = raw.trim().match(/^(\d+)d$/i);
  if (!m) {
    throw new Error(`Invalid REFRESH_TOKEN_EXPIRES_IN format: ${raw}. Expected e.g. "30d".`);
  }
  const days = Number(m[1]);
  if (!Number.isInteger(days) || days <= 0) throw new Error("REFRESH_TOKEN_EXPIRES_IN must be > 0d");
  return days * 24 * 60 * 60 * 1000;
}

module.exports = { generateRefreshTokenRaw, hashRefreshToken, refreshTtlMs };

