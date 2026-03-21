const { app } = require("./app");
const env = require("./config/env");
const logger = require("./utils/logger");
const { startAuditMonitoring } = require("./jobs/auditMonitoringRunner");

const port = env.APP_PORT || 3000;

app.listen(port, () => {
  logger.info({ port }, "HRIS backend started");
});

// Security monitoring (audit chain verification + suspicious activity alerts).
// Enable by default to make detection work out-of-the-box in Docker.
if (String(process.env.AUDIT_MONITORING_ENABLED ?? "true").toLowerCase() !== "false") {
  startAuditMonitoring();
}

