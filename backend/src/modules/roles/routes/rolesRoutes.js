const express = require("express");
const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { authorizeAnyPermission } = require("../../../middlewares/authorizePermission");
const rolesController = require("../controllers/rolesController");

const router = express.Router();
const authAndLoad = [authenticateAccessToken, enforcePasswordChange, loadRolePermissions];

router.get(
  "/",
  authAndLoad,
  authorizeAnyPermission(["rbac.manage", "employee.create", "employee.update"]),
  rolesController.listRoles
);

module.exports = { router };
