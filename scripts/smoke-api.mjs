#!/usr/bin/env node

import { logger } from "./logger.mjs";

const API_BASE_URL = process.env.API_BASE_URL || "http://localhost:3000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "ivy.admin@acme.example";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin123!";

const REQUIRED_CHECKS = [
  { name: "employees/me", method: "GET", path: "/api/employees/me" },
  { name: "menu/list", method: "GET", path: "/api/menu" },
  { name: "employees/list", method: "GET", path: "/api/employees?limit=5&offset=0" },
  { name: "leave/history", method: "GET", path: "/api/leave/history?limit=5" },
  { name: "leave/pending-approvals", method: "GET", path: "/api/leave/pending-approvals?limit=5" },
  { name: "audit-logs/list", method: "GET", path: "/api/audit-logs?limit=5" },
  { name: "security/alerts", method: "GET", path: "/api/security/alerts?limit=5" },
];

async function requestJson({ method, path, token, body }) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  let json;
  try {
    json = await response.json();
  } catch {
    json = {
      success: false,
      message: `Non-JSON response (HTTP ${response.status})`,
      details: {},
    };
  }

  return { status: response.status, json };
}

function assertSuccess(label, result) {
  if (result?.json?.success) {
    logger.info({ label }, "smoke PASS");
    return;
  }

  const message =
    result?.json?.message ||
    result?.json?.error_code ||
    `HTTP ${result?.status ?? "unknown"}`;
  throw new Error(`${label} failed: ${message}`);
}

export async function runSmoke() {
  logger.info({ apiBaseUrl: API_BASE_URL }, "running smoke test");

  const login = await requestJson({
    method: "POST",
    path: "/api/auth/login",
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  assertSuccess("auth/login", login);

  const token = login?.json?.data?.accessToken;
  if (!token) throw new Error("auth/login failed: accessToken missing");

  for (const check of REQUIRED_CHECKS) {
    const result = await requestJson({ ...check, token });
    assertSuccess(check.name, result);
  }

  logger.info("smoke test complete: all checks passed");
}

const isDirectRun = import.meta.url === `file://${process.argv[1]}`;
if (isDirectRun) {
  runSmoke().catch((err) => {
    logger.error({ err: err instanceof Error ? err.message : String(err) }, "smoke test FAIL");
    process.exit(1);
  });
}
