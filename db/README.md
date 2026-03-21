# `db/` folder

This directory holds **only** the shared PostgreSQL pool helper used by the root `db:test` script.

## Canonical schema & data

- **Migrations:** `backend/migrations/*.sql`
- **Seeds:** `backend/seeds/*.sql`
- **Runner:** `backend/src/database/runMigrations.js` (via `npm run db:migrate` from repo root)

## Contents

| Path | Purpose |
|------|---------|
| `pg.js` | `pg` `Pool` factory for utilities (e.g. root `db-test.js`) |

Legacy SQL snapshots and old `node-pg-migrate` experiments were removed; history is available in git if needed.

## Docker Postgres init

`docker/postgres/init.sql` can optionally create extensions; the backend migration **`001_init_extensions.sql`** also ensures `pgcrypto` and `uuid-ossp` exist.
