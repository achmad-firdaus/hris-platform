const path = require("path");

const logger = require("../src/utils/logger");

require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

// Ensure audit chain verification runs on the host DB connection too.
if (process.env.DB_HOST === "postgres") process.env.DB_HOST = "localhost";

const { verifyAuditLogChain } = require("../src/utils/verifyAuditLogChain");

async function run() {
  logger.info({ test: "audit-hash-chain.test" }, "starting");
  const result = await verifyAuditLogChain({ pageSize: 1000 });
  if (!result?.valid) {
    throw new Error(`Audit hash chain is broken: ${JSON.stringify(result)}`);
  }
  logger.info({ test: "audit-hash-chain.test", checked: result.checked }, "PASS audit hash chain intact");
}

run().catch((err) => {
  logger.error({ test: "audit-hash-chain.test", error: err?.stack || err?.message || String(err) }, "FAILED");
  process.exit(1);
});

