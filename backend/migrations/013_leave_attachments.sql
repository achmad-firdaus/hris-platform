BEGIN;

CREATE TABLE IF NOT EXISTS leave_attachments (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  leave_request_id uuid NOT NULL REFERENCES leave_requests(id) ON DELETE RESTRICT,
  file_kind text NOT NULL,
  mime_type text NOT NULL,
  original_filename text NOT NULL,
  storage_path text NOT NULL,
  size_bytes bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

DROP TRIGGER IF EXISTS trg_leave_attachments_set_updated_at ON leave_attachments;
CREATE TRIGGER trg_leave_attachments_set_updated_at
BEFORE UPDATE ON leave_attachments
FOR EACH ROW EXECUTE FUNCTION hris_set_updated_at();

CREATE INDEX IF NOT EXISTS idx_leave_attachments_leave_request_active
ON leave_attachments (leave_request_id)
WHERE deleted_at IS NULL;

COMMIT;

