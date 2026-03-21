const express = require("express");

const { validateLoginBody, validateChangePasswordBody } = require("../validations/authValidations");
const { login, refresh, logout, changePassword } = require("../controllers/authController");
const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { loginLimiter, refreshLimiter, writeOperationLimiter } = require("../../../middlewares/rateLimit");

const router = express.Router();

router.post("/login", loginLimiter, validateLoginBody, login);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", writeOperationLimiter, logout);
router.post(
  "/change-password",
  authenticateAccessToken,
  writeOperationLimiter,
  validateChangePasswordBody,
  changePassword
);

module.exports = { router };

