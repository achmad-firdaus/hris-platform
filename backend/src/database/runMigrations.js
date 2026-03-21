/**
 * Runs all migrations then all seeds in order.
 * Safe to run on every startup (migrations and seeds are idempotent).
 * Usage: node src/database/runMigrations.js
 * Expects: DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME (or DATABASE_URL)
 * Optional:
 * - RESET_DB=true  => drop all public tables/sequences before migrations
 * - RUN_MODE=seed  => run seeds only
 */

require('dotenv').config();

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const logger = require("../utils/logger");

const BACKEND_ROOT = path.resolve(__dirname, '..', '..');
const MIGRATIONS_DIR = path.join(BACKEND_ROOT, 'migrations');
const SEEDS_DIR = path.join(BACKEND_ROOT, 'seeds');

function getDatabaseUrl({ hostOverride } = {}) {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const enc = encodeURIComponent;
  const user = enc(process.env.DB_USER || '');
  const password = enc(process.env.DB_PASSWORD || '');
  const host = hostOverride || process.env.DB_HOST || 'localhost';
  const port = process.env.DB_PORT || '5432';
  const db = process.env.DB_NAME || 'hris';
  return `postgres://${user}:${password}@${host}:${port}/${db}`;
}

function listSqlFiles(dir) {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs.readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

async function resetDatabase(client) {
  const sql = `
DO $$ DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  )
  LOOP
    EXECUTE 'DROP TABLE IF EXISTS public.' || quote_ident(r.tablename) || ' CASCADE';
  END LOOP;

  FOR r IN (
    SELECT sequence_name
    FROM information_schema.sequences
    WHERE sequence_schema = 'public'
  )
  LOOP
    EXECUTE 'DROP SEQUENCE IF EXISTS public.' || quote_ident(r.sequence_name) || ' CASCADE';
  END LOOP;
END $$;
`;
  await client.query(sql);
}

async function runMigrationsAndSeeds() {
  const databaseUrl = getDatabaseUrl();
  let client = new Client({ connectionString: databaseUrl });

  try {
    await client.connect();
  } catch (err) {
    // When run on the host, Docker service names like `postgres` are not resolvable.
    // Retry with localhost for developer/DX scenarios without breaking Docker execution.
    const isPostgresServiceName = String(process.env.DB_HOST || "") === "postgres";
    if (isPostgresServiceName && err?.code === "ENOTFOUND") {
      const localUrl = getDatabaseUrl({ hostOverride: "localhost" });
      logger.warn({ err: err?.message }, "DB_HOST=postgres not resolvable; retrying migrations with localhost");
      client = new Client({ connectionString: localUrl });
      await client.connect();
    } else {
      logger.error({ err: err?.message }, "Cannot connect to database");
      process.exit(1);
    }
  }

  try {
    const runMode = (process.env.RUN_MODE || 'all').toLowerCase();
    const shouldReset = String(process.env.RESET_DB || '').toLowerCase() === 'true';

    if (shouldReset) {
      logger.warn("RESET_DB=true -> dropping public tables and sequences");
      await resetDatabase(client);
    }

    if (runMode !== 'seed') {
      const migrationFiles = listSqlFiles(MIGRATIONS_DIR);
      for (const file of migrationFiles) {
        const filePath = path.join(MIGRATIONS_DIR, file);
        const sql = fs.readFileSync(filePath, 'utf8');
        logger.info({ migration: file }, "Running migration");
        await client.query(sql);
      }
    }

    const seedFiles = listSqlFiles(SEEDS_DIR);
    for (const file of seedFiles) {
      const filePath = path.join(SEEDS_DIR, file);
      const sql = fs.readFileSync(filePath, 'utf8');
      logger.info({ seed: file.replace(/\d+_/, '').replace('.sql', '') }, "Running seed");
      await client.query(sql);
    }

    logger.info("Database ready");
  } catch (err) {
    logger.error({ err: err?.message }, "Database migration/seed failed");
    process.exit(1);
  } finally {
    await client.end();
  }
}

runMigrationsAndSeeds();
