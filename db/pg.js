const dotenv = require("dotenv");
const { Pool } = require("pg");

dotenv.config();

function requireEnv(name) {
  const value = process.env[name];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parsePort(name) {
  const raw = requireEnv(name);
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid ${name}: must be an integer between 1 and 65535`);
  }
  return port;
}

function createPgPool() {
  const pool = new Pool({
    host: requireEnv("DB_HOST"),
    port: parsePort("DB_PORT"),
    user: requireEnv("DB_USER"),
    password: requireEnv("DB_PASSWORD"),
    database: requireEnv("DB_NAME"),

    // Production-safe defaults
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,

    // Prevent leaking credentials in logs
    // (pg won't log password; this just keeps our intent explicit)
    application_name: "hris-backend",
  });

  return pool;
}

module.exports = { createPgPool };

