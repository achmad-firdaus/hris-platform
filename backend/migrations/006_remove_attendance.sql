BEGIN;

-- Drop attendance records table (and dependent indexes/constraints)
DROP TABLE IF EXISTS attendance_records CASCADE;

-- Remove attendance permissions from existing systems
DELETE FROM role_permissions
WHERE permission_id IN (
  SELECT id FROM permissions WHERE module = 'attendance'
);

DELETE FROM permissions
WHERE module = 'attendance';

-- Remove Attendance menu item and its menu_permissions
DELETE FROM menu_permissions
WHERE menu_id IN (
  SELECT id FROM menu_items WHERE path = '/protected/attendance'
);

DELETE FROM menu_items
WHERE path = '/protected/attendance';

COMMIT;

