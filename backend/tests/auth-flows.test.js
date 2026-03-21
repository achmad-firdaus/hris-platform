const http = require("http");
const path = require("path");
const logger = require("../src/utils/logger");

require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const BASE_URL = process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:3000";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "ivy.admin@acme.example";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "Admin123!";

function requestJson(method, urlPath, { body, cookie, token } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, BASE_URL);
    const payload = body ? JSON.stringify(body) : null;

    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    if (token) headers.authorization = `Bearer ${token}`;
    if (cookie) headers.Cookie = cookie;
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload);

    const req = http.request(
      {
        method,
        hostname: url.hostname,
        port: url.port || 80,
        path: url.pathname + url.search,
        headers,
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          let json = null;
          try {
            json = data ? JSON.parse(data) : null;
          } catch {
            json = null;
          }

          resolve({
            status: res.statusCode,
            json,
            raw: data,
            setCookie: res.headers["set-cookie"],
          });
        });
      }
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function extractRefreshTokenRaw(setCookieHeader) {
  const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  const refreshCookie = cookies.find((c) => String(c).startsWith("refresh_token="));
  if (!refreshCookie) return null;

  const match = String(refreshCookie).match(/refresh_token=([^;]+)/);
  return match?.[1] ?? null;
}

async function run() {
  logger.info({ test: "auth-flows.test" }, "starting");

  const loginRes = await requestJson("POST", "/api/auth/login", {
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  if (loginRes.status !== 200 || !loginRes.json?.success) {
    throw new Error(`login failed: status=${loginRes.status} body=${loginRes.raw}`);
  }

  const refreshTokenRaw = extractRefreshTokenRaw(loginRes.setCookie);
  if (!refreshTokenRaw) throw new Error("login did not set refresh_token cookie");

  const refreshCookieHeader = `refresh_token=${refreshTokenRaw}`;

  // refresh flow
  const refreshRes = await requestJson("POST", "/api/auth/refresh", {
    cookie: refreshCookieHeader,
  });
  if (refreshRes.status !== 200 || !refreshRes.json?.success) {
    throw new Error(`refresh failed: status=${refreshRes.status} body=${refreshRes.raw}`);
  }
  const refreshedAccessToken = refreshRes.json?.data?.accessToken;
  if (!refreshedAccessToken) throw new Error("refresh did not return data.accessToken");

  // logout flow
  const logoutRes = await requestJson("POST", "/api/auth/logout", {
    cookie: refreshCookieHeader,
  });
  if (logoutRes.status !== 200 || !logoutRes.json?.success) {
    throw new Error(`logout failed: status=${logoutRes.status} body=${logoutRes.raw}`);
  }

  // refresh after logout must fail
  const refreshAfterLogoutRes = await requestJson("POST", "/api/auth/refresh", {
    cookie: refreshCookieHeader,
  });
  if (refreshAfterLogoutRes.status === 200 && refreshAfterLogoutRes.json?.success) {
    throw new Error("refresh should not succeed after logout");
  }

  logger.info({ test: "auth-flows.test" }, "PASS auth refresh/logout");
}

run().catch((err) => {
  logger.error({ test: "auth-flows.test", error: err?.stack || err?.message || String(err) }, "FAILED");
  process.exit(1);
});

