const employeeService = require("../services/employeeService");
const { sendSuccess } = require("../../../utils/response");

async function listEmployees(req, res, next) {
  try {
    const employees = await employeeService.listEmployees({
      limit: req.validatedQuery.limit,
      offset: req.validatedQuery.offset,
    });
    return sendSuccess(res, { message: "Employees retrieved", data: { employees } });
  } catch (err) {
    return next(err);
  }
}

async function createEmployee(req, res, next) {
  try {
    const created = await employeeService.createEmployee({
      employee: req.validatedBody,
      actorUserId: req.authUserId,
      ip: req.ip,
      userAgent: req.get?.("user-agent"),
    });
    return sendSuccess(res, { message: "Employee created", data: created });
  } catch (err) {
    return next(err);
  }
}

async function getEmployeeById(req, res, next) {
  try {
    const employee = await employeeService.getEmployeeById({
      id: req.params.id,
    });
    return sendSuccess(res, { message: "Employee retrieved", data: employee });
  } catch (err) {
    return next(err);
  }
}

async function getMyProfile(req, res, next) {
  try {
    const profile = await employeeService.getSessionProfile({
      authUserId: req.authUserId,
    });
    return sendSuccess(res, { message: "Profile retrieved", data: { profile } });
  } catch (err) {
    return next(err);
  }
}

async function updateMyProfile(req, res, next) {
  try {
    const profile = await employeeService.updateMyProfile({
      authUserId: req.authUserId,
      payload: req.validatedBody,
    });
    return sendSuccess(res, { message: "Profile updated", data: { profile } });
  } catch (err) {
    return next(err);
  }
}

async function updateEmployee(req, res, next) {
  try {
    const updated = await employeeService.updateEmployee({
      id: req.params.id,
      updates: req.validatedBody,
    });
    return sendSuccess(res, { message: "Employee updated", data: { employee: updated } });
  } catch (err) {
    return next(err);
  }
}

async function softDeleteEmployee(req, res, next) {
  try {
    const result = await employeeService.softDeleteEmployee({
      id: req.params.id,
      actorUserId: req.authUserId,
      ip: req.ip,
      userAgent: req.get?.("user-agent") || null,
    });
    return sendSuccess(res, { message: "Employee deleted", data: result });
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const newPassword = req.validatedBody?.new_password;
    const result = await employeeService.resetPasswordForEmployee({
      employeeId: req.params.id,
      actorUserId: req.authUserId,
      newPassword: typeof newPassword === "string" && newPassword.trim() ? newPassword : null,
      ip: req.ip,
      userAgent: req.get?.("user-agent") || null,
    });
    return sendSuccess(res, { message: "Password reset successfully", data: result });
  } catch (err) {
    return next(err);
  }
}

async function deactivateEmployee(req, res, next) {
  try {
    await employeeService.deactivateEmployeeAccount({
      employeeId: req.params.id,
      actorUserId: req.authUserId,
      ip: req.ip,
    });
    return sendSuccess(res, { message: "User deactivated" });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listEmployees,
  createEmployee,
  getEmployeeById,
  getMyProfile,
  updateMyProfile,
  updateEmployee,
  softDeleteEmployee,
  resetPassword,
  deactivateEmployee,
};

