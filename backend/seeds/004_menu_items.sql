-- Idempotent: menu items (Dashboard, Employee, Attendance, Leave, Payroll, Audit Logs, Security Alerts, Settings)
INSERT INTO menu_items (id, name, path, icon, parent_id, order_index) VALUES
  (uuid_generate_v4(), 'Dashboard', '/protected/dashboard', 'dashboard', NULL, 0),
  (uuid_generate_v4(), 'Employees', '/protected/employees', 'users', NULL, 1),
  (uuid_generate_v4(), 'Leave', '/protected/leave', 'calendar', NULL, 2),
  (uuid_generate_v4(), 'Audit Logs', '/protected/audit-logs', 'file-text', NULL, 3),
  (uuid_generate_v4(), 'Security Alerts', '/protected/security', 'shield', NULL, 4),
  (uuid_generate_v4(), 'Settings', '/protected/settings', 'settings', NULL, 5),
  (uuid_generate_v4(), 'Roles', '/protected/settings/roles', 'users', NULL, 6),
  (uuid_generate_v4(), 'Approval Management', '/protected/settings/approval-management', 'git-merge', NULL, 7),
  (uuid_generate_v4(), 'Divisions', '/protected/settings/divisions', 'building', NULL, 8)
ON CONFLICT (path) DO UPDATE SET name = EXCLUDED.name, icon = EXCLUDED.icon, order_index = EXCLUDED.order_index;
