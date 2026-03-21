-- Idempotent: roles (admin, manager, employee + super_admin for compatibility)
INSERT INTO roles (id, name, description, is_active) VALUES
  ('a0000001-0001-4000-8000-000000000001', 'super_admin', 'Full system access', true),
  ('a0000002-0002-4000-8000-000000000002', 'admin', 'Tenant administrator', true),
  ('a0000003-0003-4000-8000-000000000003', 'manager', 'Team manager', true),
  ('a0000004-0004-4000-8000-000000000004', 'employee', 'Standard employee', true)
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description, is_active = true;
