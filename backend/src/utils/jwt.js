const jwt = require("jsonwebtoken");
const env = require("../config/env");

function signAccessToken({ authUserId, roleId }) {
  // Access token is short-lived; refresh token is rotated via DB.
  const payload = {
    sub: authUserId,
    roleId,
    userId: authUserId,
  };
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN });
}

function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

module.exports = { signAccessToken, verifyAccessToken };

