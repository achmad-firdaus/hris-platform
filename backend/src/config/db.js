const { Pool } = require("pg");
const env = require("./env");

// Centralized pg pool. Reused by repositories.
const pool = new Pool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: "hris-backend",
});

module.exports = { pool };

