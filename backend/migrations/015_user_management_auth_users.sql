BEGIN;

-- Auto-generated employee codes: EMP-0001, EMP-0002, ...
CREATE SEQUENCE IF NOT EXISTS auth_users_employee_code_seq
  START WITH 1
  INCREMENT BY 1;

-- employee_code
ALTER TABLE auth_users
  ADD COLUMN IF NOT EXISTS employee_code VARCHAR(50) NULL;

-- Ensure the sequence doesn't generate codes already used by existing employees.
-- This prevents collisions because user-management creates an employees row too.
SELECT setval(
  'auth_users_employee_code_seq',
  (
    SELECT COALESCE(
      GREATEST(
        (SELECT MAX(substring(employee_code from 'EMP-([0-9]+)')::int)
         FROM employees
         WHERE deleted_at IS NULL AND employee_code LIKE 'EMP-%'
        ),
        (SELECT MAX(substring(employee_code from 'EMP-([0-9]+)')::int)
         FROM auth_users
         WHERE deleted_at IS NULL AND employee_code LIKE 'EMP-%'
        )
      ),
      0
    ) + 1
  ),
  false
);

-- Default for future inserts (seeds/auth flows can omit employee_code).
ALTER TABLE auth_users
  ALTER COLUMN employee_code SET DEFAULT ('EMP-' || lpad(nextval('auth_users_employee_code_seq')::text, 4, '0'));

-- Backfill existing rows.
UPDATE auth_users
SET employee_code = ('EMP-' || lpad(nextval('auth_users_employee_code_seq')::text, 4, '0'))
WHERE employee_code IS NULL;

-- Global uniqueness across soft-deleted rows too (matches "UNIQUE" requirement).
CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_users_employee_code
  ON auth_users (employee_code);

ALTER TABLE auth_users
  ALTER COLUMN employee_code SET NOT NULL;

-- division_id
ALTER TABLE auth_users
  ADD COLUMN IF NOT EXISTS division_id UUID NULL;

ALTER TABLE auth_users
  DROP CONSTRAINT IF EXISTS fk_auth_users_division;

ALTER TABLE auth_users
  ADD CONSTRAINT fk_auth_users_division
  FOREIGN KEY (division_id)
  REFERENCES divisions (id)
  ON DELETE SET NULL;

-- Audit fields: created_by/updated_by (self-referencing auth_users)
ALTER TABLE auth_users
  ADD COLUMN IF NOT EXISTS created_by UUID NULL;

ALTER TABLE auth_users
  ADD COLUMN IF NOT EXISTS updated_by UUID NULL;

ALTER TABLE auth_users
  DROP CONSTRAINT IF EXISTS fk_auth_users_created_by;

ALTER TABLE auth_users
  ADD CONSTRAINT fk_auth_users_created_by
  FOREIGN KEY (created_by)
  REFERENCES auth_users (id)
  ON DELETE SET NULL;

ALTER TABLE auth_users
  DROP CONSTRAINT IF EXISTS fk_auth_users_updated_by;

ALTER TABLE auth_users
  ADD CONSTRAINT fk_auth_users_updated_by
  FOREIGN KEY (updated_by)
  REFERENCES auth_users (id)
  ON DELETE SET NULL;

COMMIT;

