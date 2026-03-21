-- Core single-instance tables: employees, auth_users, refresh_tokens.
BEGIN;

CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_code text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  work_email text NULL,
  position text NULL,
  department text NULL,
  phone text NULL,
  date_of_birth date NULL,
  hire_date date NOT NULL,
  status employee_status NOT NULL DEFAULT 'active',
  manager_employee_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CHECK (hire_date <= CURRENT_DATE)
);

DROP TRIGGER IF EXISTS trg_employees_set_updated_at ON employees;
CREATE TRIGGER trg_employees_set_updated_at
BEFORE UPDATE ON employees
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_employee_code_active
ON employees (employee_code)
WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_work_email_active
ON employees (lower(work_email))
WHERE deleted_at IS NULL AND work_email IS NOT NULL;

ALTER TABLE employees
  DROP CONSTRAINT IF EXISTS fk_employees_manager;
ALTER TABLE employees
  ADD CONSTRAINT fk_employees_manager
  FOREIGN KEY (manager_employee_id)
  REFERENCES employees (id)
  ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_employees_status
ON employees (status)
WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_employees_hire_date
ON employees (hire_date)
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS auth_users (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id uuid NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  role user_role NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CHECK (char_length(email) BETWEEN 3 AND 320)
);

DROP TRIGGER IF EXISTS trg_auth_users_set_updated_at ON auth_users;
CREATE TRIGGER trg_auth_users_set_updated_at
BEFORE UPDATE ON auth_users
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

CREATE UNIQUE INDEX IF NOT EXISTS uq_auth_users_email_active
ON auth_users (lower(email))
WHERE deleted_at IS NULL;

ALTER TABLE auth_users
  DROP CONSTRAINT IF EXISTS fk_auth_users_employee;
ALTER TABLE auth_users
  ADD CONSTRAINT fk_auth_users_employee
  FOREIGN KEY (employee_id)
  REFERENCES employees (id)
  ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_auth_users_role
ON auth_users (role)
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  auth_user_id uuid NOT NULL,
  token_hash text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz NULL,
  replaced_by_token_id uuid NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  UNIQUE (token_hash),
  CHECK (expires_at > issued_at)
);

ALTER TABLE refresh_tokens
  DROP CONSTRAINT IF EXISTS fk_refresh_tokens_auth_user;
ALTER TABLE refresh_tokens
  ADD CONSTRAINT fk_refresh_tokens_auth_user
  FOREIGN KEY (auth_user_id)
  REFERENCES auth_users (id)
  ON DELETE RESTRICT;

DROP TRIGGER IF EXISTS trg_refresh_tokens_set_updated_at ON refresh_tokens;
CREATE TRIGGER trg_refresh_tokens_set_updated_at
BEFORE UPDATE ON refresh_tokens
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_auth_user_active
ON refresh_tokens (auth_user_id)
WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at
ON refresh_tokens (expires_at)
WHERE deleted_at IS NULL;

ALTER TABLE refresh_tokens
  DROP CONSTRAINT IF EXISTS fk_refresh_tokens_replaced_by;
ALTER TABLE refresh_tokens
  ADD CONSTRAINT fk_refresh_tokens_replaced_by
  FOREIGN KEY (replaced_by_token_id)
  REFERENCES refresh_tokens (id)
  ON DELETE SET NULL;

COMMIT;
