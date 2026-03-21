BEGIN;

-- Ensure audit hash-chain integrity under concurrent inserts.
-- Without serialization, concurrent log inserts can compute the same "previous_hash"
-- before either transaction commits, creating forks that break linear verification.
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

  -- Serialize hash-chain updates across all concurrent inserts.
  PERFORM pg_advisory_xact_lock(hashtext('hris_auditlog_hash_chain'));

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

COMMIT;

