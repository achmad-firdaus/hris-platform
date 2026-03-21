const express = require("express");
const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { authorizeAnyPermission, authorizePermission } = require("../../../middlewares/authorizePermission");
const { writeOperationLimiter } = require("../../../middlewares/rateLimit");
const divisionController = require("../controllers/divisionController");
const { validateDivisionIdParams, validateUpsertDivisionBody } = require("../validations/divisionValidations");

const router = express.Router();
const authAndLoad = [authenticateAccessToken, enforcePasswordChange, loadRolePermissions];

router.get("/", authAndLoad, authorizeAnyPermission(["employee.create", "employee.update", "rbac.manage"]), divisionController.listDivisions);
router.post(
  "/",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("rbac.manage"),
  validateUpsertDivisionBody,
  divisionController.createDivision
);
router.patch(
  "/:id",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("rbac.manage"),
  validateDivisionIdParams,
  validateUpsertDivisionBody,
  divisionController.updateDivision
);
router.delete(
  "/:id",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("rbac.manage"),
  validateDivisionIdParams,
  divisionController.deleteDivision
);

module.exports = { router };
