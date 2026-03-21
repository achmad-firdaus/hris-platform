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

function nowIso() {
  return new Date().toISOString();
}

function randomEmail(prefix) {
  const s = crypto.randomBytes(8).toString("hex");
  return `${prefix}.${s}@acme.example`;
}

function strongPassword() {
  // Matches backend passwordPolicy: uppercase + lowercase + number, length>=8
  return `Aa${crypto.randomBytes(3).toString("hex")}1!aa`;
}

function datePlusDaysIsoUTC(days) {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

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

async function loginAs(email, password, { tokenStore } = {}) {
  // Rate limiting can trip during tight CI-style test runs; retry with backoff.
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const res = await requestJson("POST", "/api/auth/login", {
      body: { email, password },
    });

    if (res.status === 429) {
      const waitMs = 10000 + (attempt - 1) * 5000;
      logger.warn(
        { test: "leave-approval-flow.test", attempt, waitMs, email },
        "Login rate-limited; retrying"
      );
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => setTimeout(r, waitMs));
      // eslint-disable-next-line no-continue
      continue;
    }

    if (res.status !== 200 || !res.json?.success || !res.json?.data?.accessToken) {
      throw new Error(`login failed for ${email}: status=${res.status} body=${res.raw}`);
    }

    if (tokenStore) tokenStore.token = res.json.data.accessToken;
    return res.json.data.accessToken;
  }

  throw new Error(`login failed for ${email}: exceeded retry attempts`);
}

async function waitForAuditLog(pool, { action, entityType, entityId, timeoutMs = 7000 }) {
  const start = Date.now();

  // Poll because logAuditAsync is non-blocking.
  // eslint-disable-next-line no-constant-condition
  while (true) {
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
    if (res.rows[0]) return res.rows[0];
    if (Date.now() - start > timeoutMs) return null;
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function getRoleId(pool, roleName) {
  const res = await pool.query("SELECT id FROM roles WHERE name = $1 LIMIT 1", [roleName]);
  return res.rows[0]?.id || null;
}

async function createDivision(pool, name) {
  const res = await pool.query(
    `INSERT INTO divisions (name) VALUES ($1) RETURNING id`,
    [name]
  );
  return res.rows[0]?.id || null;
}

async function getAuthUserId(pool, email) {
  const res = await pool.query(
    "SELECT id FROM auth_users WHERE lower(email)=lower($1) AND deleted_at IS NULL LIMIT 1",
    [email]
  );
  return res.rows[0]?.id || null;
}

async function run() {
  logger.info({ test: "leave-approval-flow.test" }, "starting");
  const pool = dbPoolFromEnv();

  try {
    const adminToken = await loginAs(ADMIN_EMAIL, ADMIN_PASSWORD);

    const divisionId = await createDivision(pool, `Leave Test Division ${Date.now()}`);
    if (!divisionId) throw new Error("Failed to create test division");

    const managerRoleId = await getRoleId(pool, "manager");
    const employeeRoleId = await getRoleId(pool, "employee");
    if (!managerRoleId || !employeeRoleId) throw new Error("Required roles not found");

    const managerPassword = strongPassword();
    const employeePassword = strongPassword();
    const managerEmail = randomEmail("leave.manager");
    const employeeEmail = randomEmail("leave.employee");

    function empCode(suffix) {
      return `EMP-L${suffix}${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`.slice(0, 22);
    }

    async function createEmployeeWithPassword({ email, roleId, firstName, lastName, password }) {
      const createRes = await requestJson("POST", "/api/employees", {
        token: adminToken,
        body: {
          employee_code: empCode("x"),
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
        },
      });
      if (createRes.status !== 200 || !createRes.json?.success) {
        throw new Error(`create employee failed: status=${createRes.status} body=${createRes.raw}`);
      }
      const employeeId = createRes.json.data?.employee?.id;
      if (!employeeId) throw new Error("missing employee id from create response");

      const resetRes = await requestJson("POST", `/api/employees/${employeeId}/reset-password`, {
        token: adminToken,
        body: { new_password: password },
      });
      if (resetRes.status !== 200 || !resetRes.json?.success) {
        throw new Error(`reset password failed: status=${resetRes.status} body=${resetRes.raw}`);
      }
    }

    await createEmployeeWithPassword({
      email: managerEmail,
      roleId: managerRoleId,
      firstName: "Leave",
      lastName: "Manager",
      password: managerPassword,
    });

    await createEmployeeWithPassword({
      email: employeeEmail,
      roleId: employeeRoleId,
      firstName: "Leave",
      lastName: "Employee",
      password: employeePassword,
    });

    const managerToken = await loginAs(managerEmail, managerPassword);
    const employeeToken = await loginAs(employeeEmail, employeePassword);

    const managerAuthUserId = await getAuthUserId(pool, managerEmail);
    if (!managerAuthUserId) throw new Error("Manager auth_user id not found");

    // Single-step approval config: manager approves/rejects.
    const approvalConfigRes = await requestJson(
      "PUT",
      `/api/leave/approval-configs/${divisionId}`,
      {
        token: adminToken,
        body: {
          name: "Leave Approval Config (1-step)",
          steps: [{ step_order: 1, approver_user_id: managerAuthUserId }],
        },
      }
    );
    if (approvalConfigRes.status !== 200 || !approvalConfigRes.json?.success) {
      throw new Error(`upsert approval config failed: status=${approvalConfigRes.status} body=${approvalConfigRes.raw}`);
    }

    // 1) Apply + approve
    const startDate = datePlusDaysIsoUTC(1);
    const leaveType = "vacation";

    const applyRes1 = await requestJson("POST", "/api/leave", {
      token: employeeToken,
      body: {
        leave_type: leaveType,
        start_date: startDate,
        end_date: startDate,
        reason: "Testing leave approval flow",
      },
    });
    if (applyRes1.status !== 200 || !applyRes1.json?.success) {
      throw new Error(`apply leave failed: status=${applyRes1.status} body=${applyRes1.raw}`);
    }
    const leaveId1 = applyRes1.json?.data?.leave_request_id;
    if (!leaveId1) throw new Error("apply leave response missing leave_request_id");

    const approveRes = await requestJson("POST", `/api/leave/${leaveId1}/approve`, { token: managerToken });
    if (approveRes.status !== 200 || !approveRes.json?.success) {
      throw new Error(`approve leave failed: status=${approveRes.status} body=${approveRes.raw}`);
    }

    const leaveAudit1 = await waitForAuditLog(pool, {
      action: "leave_approve_recorded",
      entityType: "leave",
      entityId: leaveId1,
    });
    if (!leaveAudit1) throw new Error("leave_approve_recorded audit log not found");

    const leaveRow1 = await pool.query("SELECT status FROM leave_requests WHERE id = $1 AND deleted_at IS NULL", [
      leaveId1,
    ]);
    if (leaveRow1.rows[0]?.status !== "approved") throw new Error("leave approval did not set status=approved");

    // 2) Apply + reject
    const applyRes2 = await requestJson("POST", "/api/leave", {
      token: employeeToken,
      body: {
        leave_type: leaveType,
        start_date: datePlusDaysIsoUTC(2),
        end_date: datePlusDaysIsoUTC(2),
        reason: "Testing leave rejection flow",
      },
    });
    if (applyRes2.status !== 200 || !applyRes2.json?.success) {
      throw new Error(`apply leave (reject) failed: status=${applyRes2.status} body=${applyRes2.raw}`);
    }
    const leaveId2 = applyRes2.json?.data?.leave_request_id;
    if (!leaveId2) throw new Error("apply leave (reject) missing leave_request_id");

    const rejectRes = await requestJson("POST", `/api/leave/${leaveId2}/reject`, { token: managerToken });
    if (rejectRes.status !== 200 || !rejectRes.json?.success) {
      throw new Error(`reject leave failed: status=${rejectRes.status} body=${rejectRes.raw}`);
    }

    const leaveAudit2 = await waitForAuditLog(pool, {
      action: "leave_reject_recorded",
      entityType: "leave",
      entityId: leaveId2,
    });
    if (!leaveAudit2) throw new Error("leave_reject_recorded audit log not found");

    const leaveRow2 = await pool.query("SELECT status FROM leave_requests WHERE id = $1 AND deleted_at IS NULL", [
      leaveId2,
    ]);
    if (leaveRow2.rows[0]?.status !== "rejected") throw new Error("leave rejection did not set status=rejected");

    logger.info({ test: "leave-approval-flow.test", leaveId1, leaveId2 }, "PASS leave create+approve+reject");
  } finally {
    await pool.end().catch(() => {});
  }
}

run().catch((err) => {
  logger.error({ test: "leave-approval-flow.test", error: err?.stack || err?.message || String(err) }, "FAILED");
  process.exit(1);
});

