const { pool } = require("../../../config/db");

async function listDivisions() {
  const sql = `
    SELECT id, name
    FROM divisions
    WHERE deleted_at IS NULL
    ORDER BY name ASC
  `;
  const res = await pool.query(sql);
  return res.rows;
}

async function createDivision({ name }) {
  const sql = `
    INSERT INTO divisions (name)
    VALUES ($1)
    RETURNING id, name
  `;
  const res = await pool.query(sql, [name]);
  return res.rows[0] || null;
}

async function updateDivision({ id, name }) {
  const sql = `
    UPDATE divisions
    SET name = $2, updated_at = now()
    WHERE id = $1
      AND deleted_at IS NULL
    RETURNING id, name
  `;
  const res = await pool.query(sql, [id, name]);
  return res.rows[0] || null;
}

async function softDeleteDivision({ id }) {
  const sql = `
    UPDATE divisions
    SET deleted_at = now(), updated_at = now()
    WHERE id = $1
      AND deleted_at IS NULL
    RETURNING id
  `;
  const res = await pool.query(sql, [id]);
  return res.rows[0]?.id || null;
}

module.exports = {
  listDivisions,
  createDivision,
  updateDivision,
  softDeleteDivision,
};
