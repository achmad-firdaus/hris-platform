-- HR domain tables (single-instance): approvals, leave, divisions, settings.
BEGIN;

CREATE TABLE IF NOT EXISTS divisions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

DROP TRIGGER IF EXISTS trg_divisions_set_updated_at ON divisions;
CREATE TRIGGER trg_divisions_set_updated_at
BEFORE UPDATE ON divisions
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

CREATE UNIQUE INDEX IF NOT EXISTS uq_divisions_name_active
ON divisions (lower(name))
WHERE deleted_at IS NULL;

ALTER TABLE employees ADD COLUMN IF NOT EXISTS division_id uuid NULL;
ALTER TABLE employees
  DROP CONSTRAINT IF EXISTS fk_employees_division;
ALTER TABLE employees
  ADD CONSTRAINT fk_employees_division
  FOREIGN KEY (division_id)
  REFERENCES divisions (id)
  ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_employees_division
ON employees (division_id)
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS approval_templates (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  name text NOT NULL,
  entity_type text NOT NULL DEFAULT 'leave',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

DROP TRIGGER IF EXISTS trg_approval_templates_set_updated_at ON approval_templates;
CREATE TRIGGER trg_approval_templates_set_updated_at
BEFORE UPDATE ON approval_templates
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_templates_entity_active
ON approval_templates (entity_type)
WHERE is_active = true AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS approval_template_steps (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  template_id uuid NOT NULL,
  approval_level integer NOT NULL,
  approver_role user_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CHECK (approval_level >= 1)
);

DROP TRIGGER IF EXISTS trg_approval_template_steps_set_updated_at ON approval_template_steps;
CREATE TRIGGER trg_approval_template_steps_set_updated_at
BEFORE UPDATE ON approval_template_steps
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

ALTER TABLE approval_template_steps
  DROP CONSTRAINT IF EXISTS fk_approval_template_steps_template;
ALTER TABLE approval_template_steps
  ADD CONSTRAINT fk_approval_template_steps_template
  FOREIGN KEY (template_id)
  REFERENCES approval_templates (id)
  ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_template_steps_template_level_active
ON approval_template_steps (template_id, approval_level)
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS approval_configs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  division_id uuid NOT NULL,
  name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

DROP TRIGGER IF EXISTS trg_approval_configs_set_updated_at ON approval_configs;
CREATE TRIGGER trg_approval_configs_set_updated_at
BEFORE UPDATE ON approval_configs
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

ALTER TABLE approval_configs
  DROP CONSTRAINT IF EXISTS fk_approval_configs_division;
ALTER TABLE approval_configs
  ADD CONSTRAINT fk_approval_configs_division
  FOREIGN KEY (division_id)
  REFERENCES divisions (id)
  ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_configs_division_active
ON approval_configs (division_id)
WHERE is_active = true AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS approval_config_steps (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  approval_config_id uuid NOT NULL,
  step_order integer NOT NULL,
  approver_user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CHECK (step_order >= 1)
);

DROP TRIGGER IF EXISTS trg_approval_config_steps_set_updated_at ON approval_config_steps;
CREATE TRIGGER trg_approval_config_steps_set_updated_at
BEFORE UPDATE ON approval_config_steps
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

ALTER TABLE approval_config_steps
  DROP CONSTRAINT IF EXISTS fk_approval_config_steps_config;
ALTER TABLE approval_config_steps
  ADD CONSTRAINT fk_approval_config_steps_config
  FOREIGN KEY (approval_config_id)
  REFERENCES approval_configs (id)
  ON DELETE RESTRICT;

ALTER TABLE approval_config_steps
  DROP CONSTRAINT IF EXISTS fk_approval_config_steps_approver;
ALTER TABLE approval_config_steps
  ADD CONSTRAINT fk_approval_config_steps_approver
  FOREIGN KEY (approver_user_id)
  REFERENCES auth_users (id)
  ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_config_steps_config_order_active
ON approval_config_steps (approval_config_id, step_order)
WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_config_steps_config_approver_active
ON approval_config_steps (approval_config_id, approver_user_id)
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS leave_requests (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id uuid NOT NULL,
  leave_type leave_type NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text NULL,
  requested_days numeric(6,2) NULL,
  status leave_status NOT NULL DEFAULT 'requested',
  submitted_by_user_id uuid NULL,
  decided_by_user_id uuid NULL,
  decided_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CHECK (end_date >= start_date)
);

DROP TRIGGER IF EXISTS trg_leave_requests_set_updated_at ON leave_requests;
CREATE TRIGGER trg_leave_requests_set_updated_at
BEFORE UPDATE ON leave_requests
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

ALTER TABLE leave_requests
  DROP CONSTRAINT IF EXISTS fk_leave_requests_employee;
ALTER TABLE leave_requests
  ADD CONSTRAINT fk_leave_requests_employee
  FOREIGN KEY (employee_id)
  REFERENCES employees (id)
  ON DELETE RESTRICT;

ALTER TABLE leave_requests
  DROP CONSTRAINT IF EXISTS fk_leave_requests_submitted_by;
ALTER TABLE leave_requests
  ADD CONSTRAINT fk_leave_requests_submitted_by
  FOREIGN KEY (submitted_by_user_id)
  REFERENCES auth_users (id)
  ON DELETE SET NULL;

ALTER TABLE leave_requests
  DROP CONSTRAINT IF EXISTS fk_leave_requests_decided_by;
ALTER TABLE leave_requests
  ADD CONSTRAINT fk_leave_requests_decided_by
  FOREIGN KEY (decided_by_user_id)
  REFERENCES auth_users (id)
  ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_leave_requests_employee_range_type_active
ON leave_requests (employee_id, leave_type, start_date, end_date)
WHERE deleted_at IS NULL
  AND status IN ('pending', 'approved');

CREATE INDEX IF NOT EXISTS idx_leave_requests_employee_dates
ON leave_requests (employee_id, start_date DESC)
WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leave_requests_status
ON leave_requests (status)
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS leave_approvals (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  leave_request_id uuid NOT NULL,
  approval_level integer NOT NULL,
  approver_user_id uuid NOT NULL,
  status approval_status NOT NULL DEFAULT 'pending',
  note text NULL,
  decided_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CHECK (approval_level >= 1)
);

DROP TRIGGER IF EXISTS trg_leave_approvals_set_updated_at ON leave_approvals;
CREATE TRIGGER trg_leave_approvals_set_updated_at
BEFORE UPDATE ON leave_approvals
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

ALTER TABLE leave_approvals
  DROP CONSTRAINT IF EXISTS fk_leave_approvals_leave_request;
ALTER TABLE leave_approvals
  ADD CONSTRAINT fk_leave_approvals_leave_request
  FOREIGN KEY (leave_request_id)
  REFERENCES leave_requests (id)
  ON DELETE RESTRICT;

ALTER TABLE leave_approvals
  DROP CONSTRAINT IF EXISTS fk_leave_approvals_approver_user;
ALTER TABLE leave_approvals
  ADD CONSTRAINT fk_leave_approvals_approver_user
  FOREIGN KEY (approver_user_id)
  REFERENCES auth_users (id)
  ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_leave_approvals_request_level_active
ON leave_approvals (leave_request_id, approval_level)
WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leave_approvals_request_status
ON leave_approvals (leave_request_id, status)
WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS app_settings (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  key text NOT NULL,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL,
  CHECK (char_length(key) BETWEEN 1 AND 200)
);

DROP TRIGGER IF EXISTS trg_app_settings_set_updated_at ON app_settings;
CREATE TRIGGER trg_app_settings_set_updated_at
BEFORE UPDATE ON app_settings
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

CREATE UNIQUE INDEX IF NOT EXISTS uq_app_settings_key_active
ON app_settings (key)
WHERE deleted_at IS NULL;

COMMIT;
