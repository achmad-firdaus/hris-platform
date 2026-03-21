const express = require("express");

const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { authorizePermission } = require("../../../middlewares/authorizePermission");
const dashboardController = require("../controllers/dashboardController");
const { validateDashboardQuery } = require("../validations/dashboardValidations");

const router = express.Router();
const authAndLoad = [authenticateAccessToken, enforcePasswordChange, loadRolePermissions];

router.get("/summary", authAndLoad, authorizePermission("leave.read"), validateDashboardQuery, dashboardController.summary);
router.get(
  "/leave-list",
  authAndLoad,
  authorizePermission("leave.read"),
  validateDashboardQuery,
  dashboardController.leaveList
);
router.get(
  "/leave-stats",
  authAndLoad,
  authorizePermission("leave.read"),
  validateDashboardQuery,
  dashboardController.leaveStats
);
router.get("/divisions", authAndLoad, authorizePermission("leave.read"), dashboardController.divisions);
router.get(
  "/calendar",
  authAndLoad,
  authorizePermission("leave.read"),
  validateDashboardQuery,
  dashboardController.calendar
);

module.exports = { router };
