BEGIN;

-- Ensure required base roles exist.
INSERT INTO roles (id, name, description, is_active) VALUES
  ('a0000002-0002-4000-8000-000000000002', 'admin', 'System administrator', true),
  ('a0000003-0003-4000-8000-000000000003', 'manager', 'Team manager', true),
  ('a0000004-0004-4000-8000-000000000004', 'employee', 'Standard employee', true)
ON CONFLICT (name) DO UPDATE
SET description = EXCLUDED.description,
    is_active = true;

-- Backfill users missing role_id to employee role first (fail-safe default).
UPDATE auth_users au
SET
  role = 'employee'::user_role,
  role_id = r.id,
  updated_at = now()
FROM roles r
WHERE r.name = 'employee'
  AND au.role_id IS NULL;

-- Enforce role_id references roles(id) and is not nullable.
ALTER TABLE auth_users
  DROP CONSTRAINT IF EXISTS auth_users_role_id_fkey;
ALTER TABLE auth_users
  ADD CONSTRAINT auth_users_role_id_fkey
  FOREIGN KEY (role_id)
  REFERENCES roles(id)
  ON DELETE RESTRICT;

ALTER TABLE auth_users
  ALTER COLUMN role_id SET NOT NULL;

COMMIT;
