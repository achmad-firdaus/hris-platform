const { sendSuccess } = require("../../../utils/response");
const { listSecurityAlerts } = require("../services/securityAlertsService");

async function getSecurityAlerts(req, res, next) {
  try {
    const result = await listSecurityAlerts({
      query: req.validatedQuery,
    });

    return sendSuccess(res, { message: "Security alerts retrieved", data: result });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getSecurityAlerts };

