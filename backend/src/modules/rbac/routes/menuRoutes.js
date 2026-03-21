const express = require("express");
const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { getMenu } = require("../controllers/menuController");

const router = express.Router();

router.get(
  "/",
  authenticateAccessToken,
  enforcePasswordChange,
  loadRolePermissions,
  getMenu
);

module.exports = { router };
