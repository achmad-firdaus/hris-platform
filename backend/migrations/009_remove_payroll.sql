BEGIN;

-- Drop payroll-related foreign keys/constraints safely before table drops.
ALTER TABLE IF EXISTS payroll_items
  DROP CONSTRAINT IF EXISTS fk_payroll_items_run;
ALTER TABLE IF EXISTS payroll_items
  DROP CONSTRAINT IF EXISTS fk_payroll_items_employee;
ALTER TABLE IF EXISTS payroll_runs
  DROP CONSTRAINT IF EXISTS fk_payroll_runs_created_by;

-- Drop payroll-related indexes (safe if already absent).
DROP INDEX IF EXISTS uq_payroll_items_run_employee_active;
DROP INDEX IF EXISTS idx_payroll_items_employee;
DROP INDEX IF EXISTS uq_payroll_runs_period_active;
DROP INDEX IF EXISTS idx_payroll_runs_status;

-- Drop payroll tables.
DROP TABLE IF EXISTS payroll_items;
DROP TABLE IF EXISTS payroll_runs;

-- Clean menu-permission links for payroll menu path.
DELETE FROM menu_permissions
WHERE menu_id IN (
  SELECT id FROM menu_items WHERE path = '/protected/payroll'
);

-- Remove payroll menu item.
DELETE FROM menu_items
WHERE path = '/protected/payroll';

-- Clean role-permission links for payroll permissions.
DELETE FROM role_permissions
WHERE permission_id IN (
  SELECT id
  FROM permissions
  WHERE name IN ('payroll.generate', 'payroll.finalize', 'payroll.read')
     OR module = 'payroll'
);

-- Remove payroll permissions.
DELETE FROM permissions
WHERE name IN ('payroll.generate', 'payroll.finalize', 'payroll.read')
   OR module = 'payroll';

COMMIT;
