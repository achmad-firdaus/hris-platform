-- Audit logs and tamper-resistant hash-chain triggers (single-instance).
BEGIN;

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_user_id uuid NULL,
  action text NOT NULL,
  entity_type text NULL,
  entity_id uuid NULL,
  request_id uuid NULL,
  ip_address inet NULL,
  user_agent text NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  previous_hash text NULL,
  current_hash text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

ALTER TABLE audit_logs
  DROP CONSTRAINT IF EXISTS fk_audit_logs_actor;
ALTER TABLE audit_logs
  ADD CONSTRAINT fk_audit_logs_actor
  FOREIGN KEY (actor_user_id)
  REFERENCES auth_users (id)
  ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at_desc
ON audit_logs (created_at DESC)
WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor
ON audit_logs (actor_user_id)
WHERE deleted_at IS NULL;

CREATE OR REPLACE FUNCTION hris_auditlog_set_hash_chain()
RETURNS TRIGGER AS $$
DECLARE
  prev text;
  ts text;
  data text;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'audit_logs is append-only';
  END IF;

  SELECT a.current_hash INTO prev
  FROM audit_logs a
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT 1;

  prev := COALESCE(prev, '');
  ts := COALESCE(NEW.created_at::text, now()::text);
  data := COALESCE(NEW.metadata::text, '{}');

  NEW.previous_hash := prev;
  NEW.current_hash := encode(
    digest(
      prev || '|' ||
      COALESCE(NEW.action,'') || '|' ||
      COALESCE(NEW.entity_type,'') || '|' ||
      COALESCE(NEW.entity_id::text,'') || '|' ||
      ts || '|' ||
      data,
      'sha256'
    ),
    'hex'
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auditlog_set_hash_chain ON audit_logs;
CREATE TRIGGER trg_auditlog_set_hash_chain
BEFORE INSERT ON audit_logs
FOR EACH ROW
EXECUTE FUNCTION hris_auditlog_set_hash_chain();

CREATE OR REPLACE FUNCTION hris_auditlog_immutable()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auditlog_block_update ON audit_logs;
CREATE TRIGGER trg_auditlog_block_update
BEFORE UPDATE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION hris_auditlog_immutable();

DROP TRIGGER IF EXISTS trg_auditlog_block_delete ON audit_logs;
CREATE TRIGGER trg_auditlog_block_delete
BEFORE DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION hris_auditlog_immutable();

COMMIT;
