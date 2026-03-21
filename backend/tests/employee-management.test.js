// Integration test for employee + account management (former User Management).
// Assumes the backend API + DB are running and migrated/seeded.
//
// Run (example):
//   API_BASE_URL=http://localhost:3000 node backend/tests/employee-management.test.js

const http = require("http");
const crypto = require("crypto");
const path = require("path");
const { Pool } = require("pg");

require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const BASE_URL = process.env.API_BASE_URL || "http://localhost:3000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "ivy.admin@acme.example";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin123!";
const logger = require("../src/utils/logger");

function nowIso() {
  return new Date().toISOString();
}

function randomEmail(prefix) {
  const s = crypto.randomBytes(8).toString("hex");
  return `${prefix}.${s}@acme.example`;
}

function strongPassword() {
  return `Aa${crypto.randomBytes(3).toString("hex")}1!aa`;
}

function uniqueEmployeeCode() {
  return `EMP-T${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`.slice(0, 24);
}

async function requestJson(method, path, { token, body } = {}) {
  const url = new URL(path, BASE_URL);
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

  return new Promise((resolve, reject) => {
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

async function loginAsAdmin(pool) {
  const res = await requestJson("POST", "/api/auth/login", {
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });

  if (res.status !== 200 || !res.json?.data?.accessToken) {
    throw new Error(`admin login failed: status=${res.status} body=${res.raw}`);
  }

  const token = res.json.data.accessToken;
  const adminAuthUserRes = await pool.query(
    `SELECT id FROM auth_users WHERE lower(email) = $1 AND deleted_at IS NULL LIMIT 1`,
    [ADMIN_EMAIL.toLowerCase()]
  );
  const adminAuthUserId = adminAuthUserRes.rows[0]?.id;
  if (!adminAuthUserId) throw new Error("admin auth_user not found in DB");

  return { token, adminAuthUserId };
}

async function ensureDivision(pool) {
  const res = await pool.query(`SELECT id FROM divisions WHERE deleted_at IS NULL LIMIT 1`);
  if (res.rows[0]?.id) return res.rows[0].id;

  const name = `Test Division ${Date.now()}`;
  const created = await pool.query(`INSERT INTO divisions (name) VALUES ($1) RETURNING id`, [name]);
  return created.rows[0]?.id;
}

async function ensureRoleId(pool, roleName) {
  const res = await pool.query(`SELECT id FROM roles WHERE name = $1 LIMIT 1`, [roleName]);
  return res.rows[0]?.id || null;
}

async function getAuditLog(pool, { action, entityType, entityId }) {
  const res = await pool.query(
    `
      SELECT id, action, entity_type, entity_id, created_at
      FROM audit_logs
      WHERE action = $1
        AND entity_type = $2
        AND entity_id = $3
        AND deleted_at IS NULL
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    `,
    [action, entityType, entityId]
  );
  return res.rows[0] || null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForAuditLog(pool, { action, entityType, entityId, timeoutMs = 5000 }) {
  const start = Date.now();
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const log = await getAuditLog(pool, { action, entityType, entityId });
    if (log) return log;
    if (Date.now() - start > timeoutMs) return null;
    await sleep(200);
  }
}

function buildEmployeePayload({ email, divisionId, roleId }) {
  return {
    employee_code: uniqueEmployeeCode(),
    first_name: "Test",
    last_name: "Employee",
    email,
    phone: "+6281234567890",
    position: "Staff",
    department: "QA",
    division_id: divisionId,
    join_date: "2020-01-01",
    status: "active",
    role_id: roleId,
  };
}

async function run() {
  const dbHost = process.env.DB_HOST === "postgres" ? "localhost" : process.env.DB_HOST;
  const dbPort = process.env.DB_PORT || "5432";

  const pool = new Pool({
    connectionString:
      process.env.DATABASE_URL ||
      `postgresql://${process.env.DB_USER || "postgres"}:${process.env.DB_PASSWORD || "postgres"}@${dbHost || "localhost"}:${dbPort}/${
        process.env.DB_NAME || "hris"
      }`,
  });

  try {
    logger.info({ at: nowIso() }, "Starting employee management integration test");

    const divisionId = await ensureDivision(pool);
    const employeeRoleId = await ensureRoleId(pool, "employee");
    if (!employeeRoleId) throw new Error("Role 'employee' not found in DB");

    const { token: adminToken, adminAuthUserId } = await loginAsAdmin(pool);
    logger.info({ at: nowIso(), adminAuthUserId }, "Logged in as admin");

    const createPayload = buildEmployeePayload({
      email: randomEmail("emp.create"),
      divisionId,
      roleId: employeeRoleId,
    });

    const createRes = await requestJson("POST", "/api/employees", {
      token: adminToken,
      body: createPayload,
    });
    if (createRes.status !== 200 || !createRes.json?.success) {
      throw new Error(`create employee failed: status=${createRes.status} body=${createRes.raw}`);
    }

    const createdEmployee = createRes.json.data?.employee;
    if (!createdEmployee?.id) throw new Error("create employee failed: missing employee.id");

    const createdEmployeeId = createdEmployee.id;

    const authRow = await pool.query(
      `SELECT id FROM auth_users WHERE employee_id = $1 AND deleted_at IS NULL LIMIT 1`,
      [createdEmployeeId]
    );
    const createdAuthUserId = authRow.rows[0]?.id;
    if (!createdAuthUserId) throw new Error("auth_user not linked to employee");

    const createdAudit = await waitForAuditLog(pool, {
      action: "user_created",
      entityType: "auth_user",
      entityId: createdAuthUserId,
    });
    if (!createdAudit) throw new Error("user_created audit log not found");
    logger.info({ at: nowIso() }, "PASS create employee");

    const beforePwd = await pool.query(
      `SELECT password_hash FROM auth_users WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
      [createdAuthUserId]
    );
    const beforeRow = beforePwd.rows[0];
    if (!beforeRow) throw new Error("auth_user row missing after create");

    const updatePayload = {
      first_name: "Test",
      last_name: "Updated",
      email: randomEmail("emp.update"),
      phone: "+6281234567891",
      position: "Staff",
      department: "QA",
      division_id: divisionId,
      join_date: "2020-01-02",
      status: "active",
      role_id: employeeRoleId,
    };

    const updateRes = await requestJson("PATCH", `/api/employees/${createdEmployeeId}`, {
      token: adminToken,
      body: updatePayload,
    });
    if (updateRes.status !== 200 || !updateRes.json?.success) {
      throw new Error(`update employee failed: status=${updateRes.status} body=${updateRes.raw}`);
    }
    logger.info({ at: nowIso() }, "PASS update employee");

    const prevHash = beforeRow.password_hash;
    const resetPayload = { new_password: strongPassword() };
    const resetStart = new Date();
    const resetRes = await requestJson("POST", `/api/employees/${createdEmployeeId}/reset-password`, {
      token: adminToken,
      body: resetPayload,
    });
    if (resetRes.status !== 200 || !resetRes.json?.success) {
      throw new Error(`reset password failed: status=${resetRes.status} body=${resetRes.raw}`);
    }

    const afterReset = await pool.query(
      `SELECT password_hash, must_change_password FROM auth_users WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
      [createdAuthUserId]
    );
    const afterResetRow = afterReset.rows[0];
    if (!afterResetRow) throw new Error("auth_user row missing after reset");

    if (prevHash && afterResetRow.password_hash && prevHash === afterResetRow.password_hash) {
      throw new Error("password_hash did not change after reset");
    }
    if (afterResetRow.must_change_password !== false) {
      throw new Error("must_change_password should be false after admin reset");
    }

    const resetAudit = await waitForAuditLog(pool, {
      action: "password_reset",
      entityType: "auth_user",
      entityId: createdAuthUserId,
    });
    if (!resetAudit) throw new Error("password_reset audit log not found");
    if (new Date(resetAudit.created_at).getTime() < resetStart.getTime() - 1000) {
      throw new Error("password_reset audit log timestamp unexpected");
    }
    logger.info({ at: nowIso() }, "PASS reset password");

    const listRes = await requestJson("GET", `/api/employees?limit=100&offset=0`, { token: adminToken });
    if (listRes.status !== 200 || !listRes.json?.success) {
      throw new Error(`list employees failed: status=${listRes.status} body=${listRes.raw}`);
    }
    const listEmployees = listRes.json.data?.employees ?? [];
    const found = listEmployees.some((e) => String(e.id) === String(createdEmployeeId));
    if (!found) throw new Error("created employee not found in list");

    logger.info({ at: nowIso() }, "PASS list employees includes created row");

    const deleteRes = await requestJson("DELETE", `/api/employees/${createdEmployeeId}`, {
      token: adminToken,
    });
    if (deleteRes.status !== 200 || !deleteRes.json?.success) {
      throw new Error(`delete employee failed: status=${deleteRes.status} body=${deleteRes.raw}`);
    }

    const getAfterDelete = await requestJson("GET", `/api/employees/${createdEmployeeId}`, {
      token: adminToken,
    });
    if (getAfterDelete.status !== 404) {
      throw new Error(
        `expected deleted employee to be inaccessible (404), got status=${getAfterDelete.status} body=${getAfterDelete.raw}`
      );
    }

    const deleteAudit = await waitForAuditLog(pool, {
      action: "user_deleted",
      entityType: "auth_user",
      entityId: createdAuthUserId,
    });
    if (!deleteAudit) throw new Error("user_deleted audit log not found");

    logger.info({ at: nowIso() }, "PASS delete employee");
    logger.info({ at: nowIso() }, "SUCCESS: employee management test completed");
    process.exit(0);
  } catch (err) {
    logger.error(
      { test: "employee-management.test", error: err?.stack || err?.message || String(err) },
      "FAILED"
    );
    process.exit(1);
  } finally {
    await pool.end().catch(() => {});
  }
}

run();
