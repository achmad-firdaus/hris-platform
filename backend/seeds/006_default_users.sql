-- Idempotent: default super admin user (ivy.admin@acme.example, bcrypt hash for password)
-- Password hash: $2b$12$yWxFP6gr4tLhUv8ipRmkY.3cLn/diPATLx9UAnJMDCL3W.vPcM1pq
DO $$
DECLARE
  v_admin_email text := 'ivy.admin@acme.example';
  v_admin_password_hash text := '$2b$12$yWxFP6gr4tLhUv8ipRmkY.3cLn/diPATLx9UAnJMDCL3W.vPcM1pq';
  v_template_id uuid;
BEGIN
  SELECT id INTO v_template_id
  FROM approval_templates
  WHERE entity_type = 'leave'
    AND is_active = true
    AND deleted_at IS NULL
  ORDER BY created_at ASC
  LIMIT 1;

  IF v_template_id IS NULL THEN
    INSERT INTO approval_templates (name, entity_type, is_active)
    VALUES ('Default Leave Workflow (2 levels)', 'leave', true)
    RETURNING id INTO v_template_id;
  END IF;

  INSERT INTO approval_template_steps (template_id, approval_level, approver_role)
  SELECT v_template_id, 1, 'admin'::user_role
  WHERE NOT EXISTS (
    SELECT 1 FROM approval_template_steps s
    WHERE s.template_id = v_template_id AND s.approval_level = 1 AND s.deleted_at IS NULL
  );

  INSERT INTO approval_template_steps (template_id, approval_level, approver_role)
  SELECT v_template_id, 2, 'admin'::user_role
  WHERE NOT EXISTS (
    SELECT 1 FROM approval_template_steps s
    WHERE s.template_id = v_template_id AND s.approval_level = 2 AND s.deleted_at IS NULL
  );

  INSERT INTO auth_users (
    employee_id, email, password_hash, role, role_id, is_active, must_change_password, password_updated_at
  )
  SELECT
    NULL,
    v_admin_email,
    v_admin_password_hash,
    'super_admin'::user_role,
    (SELECT id FROM roles WHERE name = 'super_admin' LIMIT 1),
    true,
    false,
    now()
  WHERE NOT EXISTS (
    SELECT 1 FROM auth_users au
    WHERE lower(au.email) = v_admin_email
      AND au.deleted_at IS NULL
  );

  -- Ensure existing seeded account is promoted to super_admin.
  UPDATE auth_users
  SET
    role = 'super_admin'::user_role,
    role_id = (SELECT id FROM roles WHERE name = 'super_admin' LIMIT 1),
    is_active = true,
    updated_at = now()
  WHERE lower(email) = v_admin_email
    AND deleted_at IS NULL;
END $$;
