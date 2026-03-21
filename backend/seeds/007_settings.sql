-- Idempotent: global settings for single-tenant system.
INSERT INTO app_settings (key, value)
SELECT 'timezone', '{"default":"UTC"}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM app_settings ts
  WHERE ts.key = 'timezone' AND ts.deleted_at IS NULL
);

INSERT INTO app_settings (key, value)
SELECT 'leave_quota_vacation', '{"days":20}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM app_settings ts
  WHERE ts.key = 'leave_quota_vacation' AND ts.deleted_at IS NULL
);

INSERT INTO app_settings (key, value)
SELECT 'leave_quota_default_days', '{"days":20}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM app_settings ts
  WHERE ts.key = 'leave_quota_default_days' AND ts.deleted_at IS NULL
);
