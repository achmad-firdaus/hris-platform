function sendSuccess(res, { message = "OK", data } = {}) {
  const payload = { success: true, message };
  if (data !== undefined) payload.data = data;
  return res.status(200).json(payload);
}

function sendError(res, { message, error_code = "INTERNAL_ERROR", details = {} } = {}) {
  return res.status(400).json({
    success: false,
    message,
    error_code,
    details,
  });
}

module.exports = { sendSuccess, sendError };

