-- Consolidate "Users" into Employees: remove users.read permission and Users menu item.

DELETE FROM menu_permissions
WHERE menu_id IN (SELECT id FROM menu_items WHERE path = '/protected/users');

DELETE FROM menu_items WHERE path = '/protected/users';

DELETE FROM role_permissions
WHERE permission_id IN (SELECT id FROM permissions WHERE name = 'users.read');

DELETE FROM permissions WHERE name = 'users.read';
