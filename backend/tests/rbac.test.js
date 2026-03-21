/* Basic RBAC smoke test hitting the running API.
 * Run with: npm run test:rbac
 *
 * Assumptions:
 * - Backend is already running (e.g. via docker-compose up).
 * - Database has been migrated and seeded (`backend/migrations` + `backend/seeds`).
 *
 * This script:
 * 1. Ensures test users exist for roles admin, manager, employee.
 * 2. Logs in as each user via /api/auth/login.
 * 3. Calls selected protected endpoints and asserts expected HTTP status codes.
 *
 * It exits with code 0 on success and 1 on any failure.
 */

const http = require("http");
const crypto = require("crypto");
const path = require("path");
const { Pool } = require("pg");

// Load DB config from the project root `.env` so tests can run reliably outside Docker.
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const logger = require("../src/utils/logger");

const BASE_URL = process.env.RBAC_TEST_BASE_URL || "http://localhost:3000";

// Reuse the same development password as the default admin user.
const TEST_PASSWORD = process.env.RBAC_TEST_PASSWORD || "Admin123!";

// These emails are safe to create in development and test databases.
const ADMIN_EMAIL = process.env.RBAC_TEST_ADMIN_EMAIL || "ivy.admin@acme.example";
const MANAGER_EMAIL = process.env.RBAC_TEST_MANAGER_EMAIL || "manager.test@acme.example";
const EMPLOYEE_EMAIL = process.env.RBAC_TEST_EMPLOYEE_EMAIL || "employee.test@acme.example";

function logStep(message) {
  logger.info({ test: "RBAC TEST", message }, "step");
}

function requestJson(method, path, { body, token } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const payload = body ? JSON.stringify(body) : null;

    const options = {
      method,
      hostname: url.hostname,
      port: url.port || 80,
      path: url.pathname + url.search,
      headers: {
        "Content-Type": "application/json",
      },
    };

    if (token) {
      options.headers.authorization = `Bearer ${token}`;
    }
    if (payload) {
      options.headers["Content-Length"] = Buffer.byteLength(payload);
    }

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
          // ignore parse errors; we still expose raw body
        }
        resolve({ status: res.statusCode, body: parsed, raw: data });
      });
    });

    req.on("error", (err) => {
      reject(err);
    });

    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

async function ensureTestUsers(pool, adminToken) {
  logStep("Ensuring test users exist for manager and employee roles");

  const divisionRes = await pool.query(
    "SELECT id FROM divisions WHERE deleted_at IS NULL ORDER BY created_at ASC LIMIT 1"
  );
  let divisionId = divisionRes.rows[0]?.id;
  if (!divisionId) {
    const created = await pool.query(
      `INSERT INTO divisions (name) VALUES ($1) RETURNING id`,
      [`RBAC Test Division ${Date.now()}`]
    );
    divisionId = created.rows[0]?.id;
  }
  if (!divisionId) throw new Error("Unable to ensure a division for test user creation");

  async function ensureUser({ email, roleName, displayName }) {
    const existing = await pool.query(
      "SELECT id FROM auth_users WHERE lower(email) = lower($1) AND deleted_at IS NULL LIMIT 1",
      [email]
    );
    if (existing.rows[0]?.id) return;

    const roleRes = await pool.query("SELECT id FROM roles WHERE name = $1 LIMIT 1", [roleName]);
    if (!roleRes.rows[0]) {
      throw new Error(`Role '${roleName}' not found; make sure RBAC seeds have run.`);
    }
    const roleId = roleRes.rows[0].id;

    const parts = String(displayName).trim().split(/\s+/);
    const firstName = parts[0] || "Test";
    const lastName = parts.slice(1).join(" ") || "User";
    const employeeCode = `EMP-R${Date.now().toString(36)}${crypto.randomBytes(3).toString("hex")}`.slice(0, 24);

    const payload = {
      employee_code: employeeCode,
      first_name: firstName,
      last_name: lastName,
      email,
      phone: "+6281234567890",
      position: "Staff",
      department: "Test",
      division_id: divisionId,
      join_date: "2020-01-01",
      status: "active",
      role_id: roleId,
    };

    const createRes = await requestJson("POST", "/api/employees", { token: adminToken, body: payload });
    if (createRes.status !== 200 || !createRes.body?.success) {
      throw new Error(
        `Failed to create ${roleName} test employee: status=${createRes.status} body=${createRes.raw}`
      );
    }

    const employeeId = createRes.body?.data?.employee?.id;
    if (!employeeId) throw new Error("Missing employee id after create");

    const resetRes = await requestJson("POST", `/api/employees/${employeeId}/reset-password`, {
      token: adminToken,
      body: { new_password: TEST_PASSWORD },
    });
    if (resetRes.status !== 200 || !resetRes.body?.success) {
      throw new Error(
        `Failed to set password for ${roleName} test employee: status=${resetRes.status} body=${resetRes.raw}`
      );
    }
  }

  await ensureUser({ email: MANAGER_EMAIL, roleName: "manager", displayName: "RBAC Manager" });
  await ensureUser({ email: EMPLOYEE_EMAIL, roleName: "employee", displayName: "RBAC Employee" });
}

async function loginAs(email) {
  logStep(`Logging in as ${email}`);
  const res = await requestJson("POST", "/api/auth/login", {
    body: { email, password: TEST_PASSWORD },
  });
  if (res.status !== 200 || !res.body?.data?.accessToken) {
    const msg = `Login failed for ${email}: status=${res.status}, body=${res.raw}`;
    throw new Error(msg);
  }
  return res.body.data.accessToken;
}

async function expectStatus(token, method, path, expectedStatus) {
  const res = await requestJson(method, path, { token });
  if (res.status !== expectedStatus) {
    const err = new Error(
      `Expected ${method} ${path} to return ${expectedStatus}, got ${res.status}. Body=${res.raw}`
    );
    logger.error({ test: "RBAC TEST", error: err.message }, "expectStatus failed");
    throw err;
  }
}

async function run() {
  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      (() => {
        const dbUser = process.env.DB_USER || process.env.PGUSER || "postgres";
        const dbPassword = process.env.DB_PASSWORD || process.env.PGPASSWORD || "postgres";
        const dbHostRaw = process.env.DB_HOST || process.env.PGHOST || "localhost";
        // When tests run on the host, Docker service name `postgres` is not resolvable.
        const dbHost = dbHostRaw === "postgres" ? "localhost" : dbHostRaw;
        const dbPort = process.env.DB_PORT || process.env.PGPORT || "5432";
        const dbName = process.env.DB_NAME || process.env.PGDATABASE || "hris";
        return `postgresql://${dbUser}:${dbPassword}@${dbHost}:${dbPort}/${dbName}`;
      })(),
  });

  try {
    const adminToken = await loginAs(ADMIN_EMAIL);
    await ensureTestUsers(pool, adminToken);

    // Admin: expect broad access (sample of critical endpoints).
    logStep("Verifying admin RBAC expectations");
    await expectStatus(adminToken, "GET", "/api/employees", 200);
    await expectStatus(adminToken, "GET", "/api/audit-logs", 200);

    // Manager expectations:
    // - can read employees
    // - can manage leave flows by role policy
    const managerToken = await loginAs(MANAGER_EMAIL);
    logStep("Verifying manager RBAC expectations");
    await expectStatus(managerToken, "GET", "/api/employees", 200);
    await expectStatus(managerToken, "GET", "/api/leave/history", 200);

    // Menu visibility checks
    {
      const menuRes = await requestJson("GET", "/api/menu", { token: managerToken });
      if (menuRes.status !== 200 || !menuRes.body?.success) {
        throw new Error(`Menu check failed for manager: status=${menuRes.status} body=${menuRes.raw}`);
      }
      const perms = menuRes.body.data?.permissions ?? [];
      const menuPaths = (menuRes.body.data?.menu ?? []).map((m) => m.path);
      if (!perms.includes("employee.read")) throw new Error("Manager should have employee.read");
      if (!menuPaths.includes("/protected/employees")) throw new Error("Manager menu should include /protected/employees");
      if (menuPaths.includes("/protected/settings/roles")) {
        throw new Error("Manager menu must not include /protected/settings/roles");
      }
    }

    // Employee expectations:
    // - cannot delete employees
    // - can access own data
    const employeeToken = await loginAs(EMPLOYEE_EMAIL);
    logStep("Verifying employee RBAC expectations");
    await expectStatus(employeeToken, "GET", "/api/employees/me", 200);

    {
      const menuRes = await requestJson("GET", "/api/menu", { token: employeeToken });
      if (menuRes.status !== 200 || !menuRes.body?.success) {
        throw new Error(`Menu check failed for employee: status=${menuRes.status} body=${menuRes.raw}`);
      }
      const menuPaths = (menuRes.body.data?.menu ?? []).map((m) => m.path);

      // Employee should be able to view core leave functionality...
      if (!menuPaths.includes("/protected/leave")) throw new Error("Employee menu should include /protected/leave");

      // ...but must not see privileged areas.
      if (menuPaths.includes("/protected/audit-logs")) throw new Error("Employee menu must not include /protected/audit-logs");
      if (menuPaths.includes("/protected/security")) throw new Error("Employee menu must not include /protected/security");
      if (menuPaths.includes("/protected/settings/roles")) throw new Error("Employee menu must not include /protected/settings/roles");
      if (menuPaths.includes("/protected/settings/approval-management")) {
        throw new Error("Employee menu must not include /protected/settings/approval-management");
      }
    }

    // Assert RBAC enforcement on a real existing employee record (manager's employee).
    const managerEmployeeRes = await pool.query(
      "SELECT employee_id FROM auth_users WHERE lower(email) = lower($1) AND deleted_at IS NULL LIMIT 1",
      [MANAGER_EMAIL]
    );
    const targetEmployeeId = managerEmployeeRes.rows[0]?.employee_id;
    if (!targetEmployeeId) throw new Error("manager.test user has no employee_id");

    await expectStatus(employeeToken, "DELETE", `/api/employees/${targetEmployeeId}`, 403);

    logStep("RBAC tests completed successfully.");
    // eslint-disable-next-line no-process-exit
    process.exit(0);
  } catch (err) {
    logger.error({ test: "RBAC TEST", error: err?.stack || err?.message || String(err) }, "failed");
    // eslint-disable-next-line no-process-exit
    process.exit(1);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  run();
}

