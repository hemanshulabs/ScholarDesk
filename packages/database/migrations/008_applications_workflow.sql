BEGIN;

CREATE TABLE IF NOT EXISTS scholardesk.scholarship_applications (
  id bigserial PRIMARY KEY,
  application_code text NOT NULL UNIQUE,
  erp_student_id text NOT NULL REFERENCES scholardesk.students (erp_student_id) ON DELETE RESTRICT,
  academic_year text NOT NULL,
  scheme_code text NOT NULL,
  scheme_name text NOT NULL,
  status text NOT NULL CHECK (
    status IN (
      'draft',
      'pending',
      'under_verification',
      'verified',
      'approved',
      'returned_for_correction',
      'rejected'
    )
  ),
  student_note text,
  latest_remark text,
  rejection_reason text,
  missing_doc_codes text[] NOT NULL DEFAULT ARRAY[]::text[],
  category_snapshot text NOT NULL,
  income_snapshot integer NOT NULL,
  submitted_at timestamptz,
  verified_by_subject text,
  verified_at timestamptz,
  approved_by_subject text,
  approved_at timestamptz,
  rejected_by_subject text,
  rejected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (erp_student_id, academic_year, scheme_code)
);

CREATE TABLE IF NOT EXISTS scholardesk.application_status_history (
  id bigserial PRIMARY KEY,
  application_id bigint NOT NULL REFERENCES scholardesk.scholarship_applications (id) ON DELETE CASCADE,
  from_status text,
  to_status text NOT NULL,
  actor_subject text NOT NULL,
  actor_role text NOT NULL,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scholardesk.application_audit_log (
  id bigserial PRIMARY KEY,
  application_id bigint,
  application_code text,
  erp_student_id text,
  actor_subject text NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  previous_status text,
  next_status text,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS scholarship_applications_status_idx
  ON scholardesk.scholarship_applications (academic_year, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS scholarship_applications_student_idx
  ON scholardesk.scholarship_applications (erp_student_id, academic_year);

CREATE INDEX IF NOT EXISTS application_status_history_app_idx
  ON scholardesk.application_status_history (application_id, created_at ASC, id ASC);

CREATE INDEX IF NOT EXISTS application_audit_log_created_idx
  ON scholardesk.application_audit_log (created_at DESC, id DESC);

-- Least-privilege grants for restricted Worker role (skipped in PGlite unit tests).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scholardesk_worker') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE scholardesk.scholarship_applications TO scholardesk_worker;
    GRANT SELECT, INSERT ON TABLE
      scholardesk.application_status_history,
      scholardesk.application_audit_log
    TO scholardesk_worker;
    GRANT USAGE, SELECT ON SEQUENCE
      scholardesk.scholarship_applications_id_seq,
      scholardesk.application_status_history_id_seq,
      scholardesk.application_audit_log_id_seq
    TO scholardesk_worker;
  END IF;
END
$$;

COMMIT;
