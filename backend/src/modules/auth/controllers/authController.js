const { sendSuccess } = require("../../../utils/response");
const authService = require("../services/authService");
function cookieOptions() {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? "strict" : "lax",
    path: "/api/auth",
  };
}

function clearRefreshCookie(res) {
  res.cookie("refresh_token", "", { ...cookieOptions(), maxAge: 0 });
}

async function register(req, res, next) {
  try {
    const { email, password } = req.validatedBody;
    const result = await authService.register({ email, password });

    res.cookie("refresh_token", result.refreshTokenRaw, {
      ...cookieOptions(),
      maxAge: result.refreshExpiresAt.getTime() - Date.now(),
    });

    return sendSuccess(res, { message: "Registered", data: { accessToken: result.accessToken } });
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const { email, password } = req.validatedBody;
    const result = await authService.login({
      email,
      password,
      ip: req.ip,
    });

    res.cookie("refresh_token", result.refreshTokenRaw, {
      ...cookieOptions(),
      maxAge: result.refreshExpiresAt.getTime() - Date.now(),
    });

    return sendSuccess(res, { message: "Logged in", data: { accessToken: result.accessToken } });
  } catch (err) {
    // Ensure we never accidentally keep a previous refresh token.
    clearRefreshCookie(res);
    return next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const refreshTokenRaw = req.cookies?.refresh_token;
    const result = await authService.refresh({
      refreshTokenRaw,
      ip: req.ip,
    });

    res.cookie("refresh_token", result.refreshTokenRaw, {
      ...cookieOptions(),
      maxAge: result.refreshExpiresAt.getTime() - Date.now(),
    });

    return sendSuccess(res, { message: "Refreshed", data: { accessToken: result.accessToken } });
  } catch (err) {
    clearRefreshCookie(res);
    return next(err);
  }
}

async function logout(req, res, next) {
  try {
    const refreshTokenRaw = req.cookies?.refresh_token;
    await authService.logout({ refreshTokenRaw });
    clearRefreshCookie(res);
    return sendSuccess(res, { message: "Logged out" });
  } catch (err) {
    clearRefreshCookie(res);
    return next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { old_password, new_password } = req.validatedBody;
    await authService.changePassword({
      authUserId: req.authUserId,
      oldPassword: old_password,
      newPassword: new_password,
      ip: req.ip,
    });
    clearRefreshCookie(res);
    return sendSuccess(res, { message: "Password changed successfully. Please login again." });
  } catch (err) {
    return next(err);
  }
}

module.exports = { register, login, refresh, logout, changePassword };

