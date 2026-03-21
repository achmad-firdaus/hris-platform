const { createPgPool } = require("./db/pg");
const logger = require("./backend/src/utils/logger");

async function main() {
  const pool = createPgPool();
  try {
    const res = await pool.query("SELECT 1 AS ok");
    const ok = res?.rows?.[0]?.ok;
    if (ok !== 1) throw new Error("Unexpected test query result");

    logger.info({ ok }, "Database connection OK");
  } catch (err) {
    logger.error(
      {
        error_code: "DB_CONNECTION_FAILED",
        error: err instanceof Error ? err.message : String(err),
      },
      "Database connection failed"
    );
    process.exitCode = 1;
  } finally {
    // Always close connections from this script.
    await pool.end().catch(() => {});
  }
}

main();

