-- Credential management fields for auth_users
BEGIN;

ALTER TABLE auth_users
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS password_updated_at timestamptz NULL;

-- Keep existing users usable after migration.
UPDATE auth_users
SET must_change_password = false
WHERE password_hash IS NOT NULL
  AND must_change_password = true;

COMMIT;

