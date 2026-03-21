const express = require("express");

const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { authorizePermission } = require("../../../middlewares/authorizePermission");
const { sensitiveReadLimiter } = require("../../../middlewares/rateLimit");
const { validateSecurityAlertsQuery } = require("../validations/securityAlertsValidations");
const { getSecurityAlerts } = require("../controllers/securityAlertsController");

const router = express.Router();
const authAndLoad = [authenticateAccessToken, enforcePasswordChange, loadRolePermissions];

router.get(
  "/alerts",
  authAndLoad,
  sensitiveReadLimiter,
  authorizePermission("security.read"),
  validateSecurityAlertsQuery,
  getSecurityAlerts
);

module.exports = { router };

