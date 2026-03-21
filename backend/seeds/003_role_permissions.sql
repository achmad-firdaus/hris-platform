-- Idempotent: role-permission mapping. Admin/super_admin get *; manager/employee get subset.
INSERT INTO role_permissions (role_id, permission_id)
SELECT 'a0000001-0001-4000-8000-000000000001', id FROM permissions WHERE name = '*'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'a0000002-0002-4000-8000-000000000002', id FROM permissions WHERE name = '*'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Explicit allow to view non-pending leave history across all divisions.
-- This is more deterministic than relying on the wildcard '*' permission.
INSERT INTO role_permissions (role_id, permission_id)
SELECT 'a0000001-0001-4000-8000-000000000001', id FROM permissions WHERE name = 'leave.read_all_divisions'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT 'a0000002-0002-4000-8000-000000000002', id FROM permissions WHERE name = 'leave.read_all_divisions'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.id = 'a0000003-0003-4000-8000-000000000003'
  AND p.name IN ('employee.read', 'employee.update', 'leave.approve', 'leave.read', 'dashboard.read', 'settings.read')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE r.id = 'a0000004-0004-4000-8000-000000000004'
  AND p.name IN ('employee.read.self', 'leave.create', 'leave.read', 'dashboard.read', 'settings.read')
ON CONFLICT (role_id, permission_id) DO NOTHING;
