const express = require("express");

const { router: employeeRouter } = require("../modules/employee/routes/employeeRoutes");
const { router: authRouter } = require("../modules/auth/routes/authRoutes");
const { router: leaveRouter } = require("../modules/leave/routes/leaveRoutes");
const { router: auditLogRouter } = require("../modules/audit/routes/auditLogRoutes");
const { router: securityAlertsRouter } = require("../modules/security/routes/securityAlertsRoutes");
const { router: menuRouter } = require("../modules/rbac/routes/menuRoutes");
const { router: rbacRoleRouter } = require("../modules/rbac/routes/roleRoutes");
const { router: rolesRouter } = require("../modules/roles/routes/rolesRoutes");
const { router: divisionRouter } = require("../modules/division/routes/divisionRoutes");
const { router: dashboardRouter } = require("../modules/dashboard/routes/dashboardRoutes");

const router = express.Router();

// Dynamic menu + permissions for current user (RBAC)
router.use("/menu", menuRouter);
router.use("/rbac", rbacRoleRouter);
router.use("/roles", rolesRouter);

// Employee endpoints
router.use("/employees", employeeRouter);
router.use("/divisions", divisionRouter);

// Auth endpoints
router.use("/auth", authRouter);

// Leave endpoints
router.use("/leave", leaveRouter);
router.use("/dashboard", dashboardRouter);

// Audit logs (admin only)
router.use("/audit-logs", auditLogRouter);

// Security alerts (admin only)
router.use("/security", securityAlertsRouter);

module.exports = { router };

