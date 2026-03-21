-- Add roles.is_active for fully dynamic RBAC
BEGIN;

ALTER TABLE roles
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

COMMIT;

