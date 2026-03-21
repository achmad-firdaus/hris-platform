BEGIN;

UPDATE auth_users
SET
  role = 'super_admin'::user_role,
  role_id = (SELECT id FROM roles WHERE name = 'super_admin' LIMIT 1),
  is_active = true,
  updated_at = now()
WHERE lower(email) = 'ivy.admin@acme.example'
  AND deleted_at IS NULL;

COMMIT;

