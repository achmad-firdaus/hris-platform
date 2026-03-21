const express = require("express");

const {
  getEmployeeById,
  listEmployees,
  createEmployee,
  updateEmployee,
  softDeleteEmployee,
  getMyProfile,
  updateMyProfile,
  resetPassword,
  deactivateEmployee,
} = require("../controllers/employeeController");
const { validateEmployeeIdParams } = require("../validations/employeeValidations");
const {
  validateCreateEmployeeBody,
  validateUpdateEmployeeBody,
  validateEmployeeListQuery,
  validateUpdateMyProfileBody,
  validateOptionalResetPasswordBody,
} = require("../validations/employeeValidations");
const { authenticateAccessToken } = require("../../../middlewares/authenticateAccessToken");
const { enforcePasswordChange } = require("../../../middlewares/enforcePasswordChange");
const { loadRolePermissions } = require("../../../middlewares/loadRolePermissions");
const { authorizePermission, authorizeAnyPermission } = require("../../../middlewares/authorizePermission");
const { ensureEmployeeSelfOnly } = require("../../../middlewares/ownership/employeeOwnership");
const { writeOperationLimiter } = require("../../../middlewares/rateLimit");

const router = express.Router();

const authAndLoad = [authenticateAccessToken, enforcePasswordChange, loadRolePermissions];

// Session profile (same as former GET /api/users/me)
router.get("/me", authAndLoad, getMyProfile);
router.patch("/me", authAndLoad, writeOperationLimiter, validateUpdateMyProfileBody, updateMyProfile);

router.post(
  "/:id/reset-password",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("rbac.manage"),
  validateEmployeeIdParams,
  validateOptionalResetPasswordBody,
  resetPassword
);
router.post(
  "/:id/deactivate",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("rbac.manage"),
  validateEmployeeIdParams,
  deactivateEmployee
);

// GET /api/employees/:id — requires employee.read
router.get(
  "/:id",
  authAndLoad,
  authorizeAnyPermission(["employee.read", "employee.read.self"]),
  validateEmployeeIdParams,
  ensureEmployeeSelfOnly,
  getEmployeeById
);

// GET /api/employees — requires employee.read
router.get(
  "/",
  authAndLoad,
  authorizePermission("employee.read"),
  validateEmployeeListQuery,
  listEmployees
);

// POST /api/employees — requires employee.create
router.post(
  "/",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("employee.create"),
  validateCreateEmployeeBody,
  createEmployee
);

// PATCH /api/employees/:id — requires employee.update
router.patch(
  "/:id",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("employee.update"),
  validateEmployeeIdParams,
  validateUpdateEmployeeBody,
  updateEmployee
);

// PUT /api/employees/:id — alias for full update support
router.put(
  "/:id",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("employee.update"),
  validateEmployeeIdParams,
  validateUpdateEmployeeBody,
  updateEmployee
);

// DELETE /api/employees/:id — requires employee.delete
router.delete(
  "/:id",
  authAndLoad,
  writeOperationLimiter,
  authorizePermission("employee.delete"),
  validateEmployeeIdParams,
  softDeleteEmployee
);

module.exports = { router };

