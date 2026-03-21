const { sendSuccess } = require("../../../utils/response");
const dashboardService = require("../services/dashboardService");

async function summary(req, res, next) {
  try {
    const data = await dashboardService.getSummary({
      authUserId: req.authUserId,
      permissions: Array.isArray(req.permissions) ? req.permissions : [],
      query: req.validatedQuery || {},
    });
    return sendSuccess(res, { message: "Dashboard summary retrieved", data });
  } catch (err) {
    return next(err);
  }
}

async function leaveList(req, res, next) {
  try {
    const data = await dashboardService.getLeaveList({
      authUserId: req.authUserId,
      permissions: Array.isArray(req.permissions) ? req.permissions : [],
      query: req.validatedQuery || {},
    });
    return sendSuccess(res, { message: "Dashboard leave list retrieved", data });
  } catch (err) {
    return next(err);
  }
}

async function leaveStats(req, res, next) {
  try {
    const data = await dashboardService.getLeaveStats({
      authUserId: req.authUserId,
      permissions: Array.isArray(req.permissions) ? req.permissions : [],
      query: req.validatedQuery || {},
    });
    return sendSuccess(res, { message: "Dashboard leave stats retrieved", data });
  } catch (err) {
    return next(err);
  }
}

async function divisions(req, res, next) {
  try {
    const data = await dashboardService.getDivisions({
      authUserId: req.authUserId,
      permissions: Array.isArray(req.permissions) ? req.permissions : [],
    });
    return sendSuccess(res, { message: "Dashboard divisions retrieved", data: { records: data } });
  } catch (err) {
    return next(err);
  }
}

async function calendar(req, res, next) {
  try {
    const data = await dashboardService.getCalendar({
      authUserId: req.authUserId,
      permissions: Array.isArray(req.permissions) ? req.permissions : [],
      query: req.validatedQuery || {},
    });
    return sendSuccess(res, { message: "Dashboard calendar retrieved", data: { records: data } });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  summary,
  leaveList,
  leaveStats,
  divisions,
  calendar,
};
