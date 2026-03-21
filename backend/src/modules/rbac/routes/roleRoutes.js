const express = require("express");
const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { authorizePermission } = require("../../../middlewares/authorizePermission");
const { writeOperationLimiter } = require("../../../middlewares/rateLimit");
const roleController = require("../controllers/roleController");

const router = express.Router();
const authAndLoad = [authenticateAccessToken, enforcePasswordChange, loadRolePermissions, authorizePermission("rbac.manage")];

router.get("/meta", authAndLoad, roleController.listRbacMeta);
router.post("/roles", authAndLoad, writeOperationLimiter, roleController.createRole);
router.patch("/roles/:id", authAndLoad, writeOperationLimiter, roleController.updateRole);
router.put(
  "/roles/:id/permissions",
  authAndLoad,
  writeOperationLimiter,
  roleController.replaceRolePermissions
);
router.put("/roles/:id/menus", authAndLoad, writeOperationLimiter, roleController.replaceRoleMenus);

module.exports = { router };

