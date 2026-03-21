const http = require("http");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");

const logger = require("../src/utils/logger");

require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

// Allow local execution of DB-backed tests.
if (process.env.DB_HOST === "postgres") process.env.DB_HOST = "localhost";

const BASE_URL = process.env.API_BASE_URL || "http://localhost:3000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "ivy.admin@acme.example";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin123!";

const EMPLOYEE_EMAIL = process.env.RBAC_TEST_EMPLOYEE_EMAIL || "employee.test@acme.example";
const TEST_PASSWORD = process.env.RBAC_TEST_PASSWORD || "Admin123!";

// Lower thresholds so we can deterministically hit detection within test runs.
process.env.SECURITY_MONITOR_ABUSE_MIN_DENIED = String(
  Number(process.env.SECURITY_MONITOR_ABUSE_MIN_DENIED ?? 3)
);

function requestJson(method, urlPath, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, BASE_URL);
    const payload = body ? JSON.stringify(body) : null;

    const options = {
      method,
      hostname: url.hostname,
      port: url.port || 80,
      path: url.pathname + url.search,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
    };

    if (token) options.headers.authorization = `Bearer ${token}`;
    if (payload) options.headers["Content-Length"] = Buffer.byteLength(payload);

    const req = http.request(options, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        data += chunk;
      });
      res.on("end", () => {
        let parsed = null;
        try {
          parsed = data ? JSON.parse(data) : null;
        } catch {
          parsed = null;
        }

        resolve({ status: res.statusCode, json: parsed, raw: data });
      });
    });

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function dbPoolFromEnv() {
  const host = process.env.DB_HOST === "postgres" ? "localhost" : process.env.DB_HOST || "localhost";
  const port = process.env.DB_PORT || "5432";
  const dbName = process.env.DB_NAME || "db_hris";
  const user = process.env.DB_USER || "postgres";
  const password = process.env.DB_PASSWORD || "mysecretpassword";

  return new Pool({
    connectionString: `postgresql://${user}:${password}@${host}:${port}/${dbName}`,
  });
}

async function loginAs(email, password) {
  const res = await requestJson("POST", "/api/auth/login", {
    body: { email, password },
  });
  if (res.status !== 200 || !res.json?.success || !res.json?.data?.accessToken) {
    throw new Error(`login failed for ${email}: status=${res.status} body=${res.raw}`);
  }
  return res.json.data.accessToken;
}

async function waitForSecurityAlert(pool, { pattern, timeoutMs = 7000 }) {
  const start = Date.now();
  while (true) {
    const res = await pool.query(
      `
        SELECT action, metadata->>'pattern' AS pattern
        FROM audit_logs
        WHERE deleted_at IS NULL
          AND action = 'suspicious_activity_detected'
          AND metadata->>'pattern' = $1
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [pattern]
    );
    if (res.rows[0]) return res.rows[0];
    if (Date.now() - start > timeoutMs) return null;
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function run() {
  logger.info({ test: "security-alerts.test" }, "starting");
  const pool = dbPoolFromEnv();

  try {
    // The detection logic groups authorization_denied by ip_address, so these
    // failed permissions must happen quickly from the same test client IP.
    const adminToken = await loginAs(ADMIN_EMAIL, ADMIN_PASSWORD);
    const employeeToken = await loginAs(EMPLOYEE_EMAIL, TEST_PASSWORD);

    const deniedLeaveId = crypto.randomUUID();
    const deniedAttempts = 5;

    for (let i = 0; i < deniedAttempts; i += 1) {
      const res = await requestJson("POST", `/api/leave/${deniedLeaveId}/approve`, {
        token: employeeToken,
      });
      if (res.status !== 403) {
        throw new Error(`Expected 403 from employee for authorization_denied test, got ${res.status}: ${res.raw}`);
      }
    }

    // Run detection + alert insertion synchronously for the test.
    const { verifyAndAlertSystem } = require("../src/jobs/auditMonitoringRunner");
    await verifyAndAlertSystem();

    const inserted = await waitForSecurityAlert(pool, {
      pattern: "privilege_abuse_authorization_denied",
    });
    if (!inserted) {
      throw new Error("Expected suspicious_activity_detected alert for privilege_abuse_authorization_denied");
    }

    const alertsRes = await requestJson("GET", "/api/security/alerts?limit=10", { token: adminToken });
    if (alertsRes.status !== 200 || !alertsRes.json?.success) {
      throw new Error(`security alerts fetch failed: status=${alertsRes.status} body=${alertsRes.raw}`);
    }

    const records = alertsRes.json.data?.records ?? [];
    const hasPattern = records.some((r) => r.pattern === "privilege_abuse_authorization_denied");
    if (!hasPattern) {
      throw new Error("security alerts endpoint did not include the expected pattern");
    }

    logger.info({ test: "security-alerts.test" }, "PASS security alert detection");
  } finally {
    await pool.end().catch(() => {});
  }
}

run().catch((err) => {
  logger.error({ test: "security-alerts.test", error: err?.stack || err?.message || String(err) }, "FAILED");
  process.exit(1);
});

