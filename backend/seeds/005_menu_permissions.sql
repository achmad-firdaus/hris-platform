-- Idempotent: link menu items to permissions (by path and permission name)
DO $$
DECLARE
  m_dashboard uuid; m_employees uuid; m_leave uuid; m_audit uuid; m_security uuid; m_settings uuid; m_roles uuid; m_approval_mgmt uuid; m_divisions uuid;
  p_dash uuid; p_emp_read uuid; p_leave_read uuid; p_leave_create uuid; p_leave_approve uuid;
  p_audit uuid; p_sec uuid; p_settings uuid; p_rbac_manage uuid; p_all uuid;
BEGIN
  SELECT id INTO m_dashboard FROM menu_items WHERE path = '/protected/dashboard' LIMIT 1;
  SELECT id INTO m_employees FROM menu_items WHERE path = '/protected/employees' LIMIT 1;
  SELECT id INTO m_leave FROM menu_items WHERE path = '/protected/leave' LIMIT 1;
  SELECT id INTO m_audit FROM menu_items WHERE path = '/protected/audit-logs' LIMIT 1;
  SELECT id INTO m_security FROM menu_items WHERE path = '/protected/security' LIMIT 1;
  SELECT id INTO m_settings FROM menu_items WHERE path = '/protected/settings' LIMIT 1;
  SELECT id INTO m_roles FROM menu_items WHERE path = '/protected/settings/roles' LIMIT 1;
  SELECT id INTO m_approval_mgmt FROM menu_items WHERE path = '/protected/settings/approval-management' LIMIT 1;
  SELECT id INTO m_divisions FROM menu_items WHERE path = '/protected/settings/divisions' LIMIT 1;

  SELECT id INTO p_dash FROM permissions WHERE name = 'dashboard.read' LIMIT 1;
  SELECT id INTO p_emp_read FROM permissions WHERE name = 'employee.read' LIMIT 1;
  SELECT id INTO p_leave_read FROM permissions WHERE name = 'leave.read' LIMIT 1;
  SELECT id INTO p_leave_create FROM permissions WHERE name = 'leave.create' LIMIT 1;
  SELECT id INTO p_leave_approve FROM permissions WHERE name = 'leave.approve' LIMIT 1;
  SELECT id INTO p_audit FROM permissions WHERE name = 'audit.read' LIMIT 1;
  SELECT id INTO p_sec FROM permissions WHERE name = 'security.read' LIMIT 1;
  SELECT id INTO p_settings FROM permissions WHERE name = 'settings.read' LIMIT 1;
  SELECT id INTO p_rbac_manage FROM permissions WHERE name = 'rbac.manage' LIMIT 1;
  SELECT id INTO p_all FROM permissions WHERE name = '*' LIMIT 1;

  IF m_dashboard IS NOT NULL AND p_dash IS NOT NULL THEN
    INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_dashboard, p_dash) ON CONFLICT (menu_id, permission_id) DO NOTHING;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_dashboard, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;
  IF m_employees IS NOT NULL AND p_emp_read IS NOT NULL THEN
    INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_employees, p_emp_read) ON CONFLICT (menu_id, permission_id) DO NOTHING;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_employees, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;
  IF m_leave IS NOT NULL THEN
    IF p_leave_read IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_leave, p_leave_read) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
    IF p_leave_create IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_leave, p_leave_create) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
    IF p_leave_approve IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_leave, p_leave_approve) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_leave, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;
  IF m_audit IS NOT NULL AND p_audit IS NOT NULL THEN
    INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_audit, p_audit) ON CONFLICT (menu_id, permission_id) DO NOTHING;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_audit, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;
  IF m_security IS NOT NULL AND p_sec IS NOT NULL THEN
    INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_security, p_sec) ON CONFLICT (menu_id, permission_id) DO NOTHING;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_security, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;
  IF m_settings IS NOT NULL AND p_settings IS NOT NULL THEN
    INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_settings, p_settings) ON CONFLICT (menu_id, permission_id) DO NOTHING;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_settings, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;

  IF m_roles IS NOT NULL AND p_rbac_manage IS NOT NULL THEN
    INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_roles, p_rbac_manage) ON CONFLICT (menu_id, permission_id) DO NOTHING;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_roles, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;
  IF m_approval_mgmt IS NOT NULL AND p_rbac_manage IS NOT NULL THEN
    INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_approval_mgmt, p_rbac_manage) ON CONFLICT (menu_id, permission_id) DO NOTHING;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_approval_mgmt, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;
  IF m_divisions IS NOT NULL AND p_rbac_manage IS NOT NULL THEN
    INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_divisions, p_rbac_manage) ON CONFLICT (menu_id, permission_id) DO NOTHING;
    IF p_all IS NOT NULL THEN INSERT INTO menu_permissions (menu_id, permission_id) VALUES (m_divisions, p_all) ON CONFLICT (menu_id, permission_id) DO NOTHING; END IF;
  END IF;
END $$;
