BEGIN;

-- Security hardening:
-- Only `super_admin` and `admin` should ever receive wildcard '*' permission.
-- If older seed data (or manual DB mutations) granted '*' to `manager`/`employee`,
-- it would effectively bypass authorization checks.
DELETE FROM role_permissions rp
USING roles r, permissions p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND p.name = '*'
  AND r.name IN ('manager', 'employee');

COMMIT;

