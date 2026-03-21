-- Idempotent: permissions (module.action). Required set + wildcard for admin.
INSERT INTO permissions (id, name, module, action)
SELECT uuid_generate_v4(), v.name, v.module, v.action
FROM (VALUES
  ('employee.create', 'employee', 'create'),
  ('employee.read', 'employee', 'read'),
  ('employee.read.self', 'employee', 'read_self'),
  ('employee.update', 'employee', 'update'),
  ('employee.delete', 'employee', 'delete'),
  ('leave.create', 'leave', 'create'),
  ('leave.approve', 'leave', 'approve'),
  ('audit.read', 'audit', 'read'),
  ('security.read', 'security', 'read'),
  ('rbac.manage', 'rbac', 'manage'),
  ('leave.read', 'leave', 'read'),
  ('leave.read_all_divisions', 'leave', 'read_all_divisions'),
  ('dashboard.read', 'dashboard', 'read'),
  ('settings.read', 'settings', 'read')
) AS v(name, module, action)
WHERE NOT EXISTS (SELECT 1 FROM permissions p WHERE p.name = v.name);

INSERT INTO permissions (id, name, module, action) VALUES
  ('b0000001-0001-4000-8000-000000000001', '*', 'system', 'all')
ON CONFLICT (name) DO NOTHING;
