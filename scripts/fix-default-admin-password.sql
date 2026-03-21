-- One-time fix: set default admin password to a Node bcrypt hash so login works.
-- Use when you get "Invalid credentials" for ivy.admin@acme.example / Admin123!
-- (e.g. DB was created before init used a Node-compatible hash.)
-- Hash below is bcrypt for 'Admin123!' (12 rounds).

UPDATE auth_users
SET password_hash = '$2b$12$yWxFP6gr4tLhUv8ipRmkY.3cLn/diPATLx9UAnJMDCL3W.vPcM1pq'
  , email = 'ivy.admin@acme.example'
  , role = 'admin'::user_role
WHERE tenant_id IN (
  'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  '11111111-1111-1111-1111-111111111111'
)
  AND lower(email) IN ('admin@local.test', 'ivy.admin@acme.example')
  AND deleted_at IS NULL;

-- If DB volume already initialized the leave workflow steps for `super_admin`,
-- update them to `admin` so the default admin can approve pending leave requests.
UPDATE approval_template_steps
SET approver_role = 'admin'::user_role
WHERE tenant_id IN (
  'f47ac10b-58cc-4372-a567-0e02b2c3d479',
  '11111111-1111-1111-1111-111111111111'
)
  AND approver_role = 'super_admin'::user_role
  AND deleted_at IS NULL;
