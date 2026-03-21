-- Docker Postgres init for single-tenant mode.
-- Schema/migrations are applied by backend migrate script.
-- Keep this file lightweight and tenant-free.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
