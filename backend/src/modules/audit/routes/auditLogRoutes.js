const express = require("express");

const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { authorizePermission } = require("../../../middlewares/authorizePermission");
const { sensitiveReadLimiter, writeOperationLimiter } = require("../../../middlewares/rateLimit");
const { validateAuditLogQuery } = require("../validations/auditLogsValidations");
const auditController = require("../controllers/auditLogController");

const router = express.Router();
const authAndLoad = [authenticateAccessToken, enforcePasswordChange, loadRolePermissions];

router.get(
  "/",
  authAndLoad,
  sensitiveReadLimiter,
  authorizePermission("audit.read"),
  validateAuditLogQuery,
  auditController.getAuditLogs
);

router.post(
  "/verify",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("audit.read"),
  auditController.verifyChain
);

module.exports = { router };

