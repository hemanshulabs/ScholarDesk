BEGIN;

CREATE TABLE IF NOT EXISTS scholardesk.document_master (
  doc_code text PRIMARY KEY,
  title text NOT NULL,
  doc_group text NOT NULL CHECK (doc_group IN ('common', 'category', 'renewal', 'academic', 'conditional')),
  permanent boolean NOT NULL,
  mandatory boolean NOT NULL,
  applicable_categories text[]
);

INSERT INTO scholardesk.document_master (doc_code, title, doc_group, permanent, mandatory, applicable_categories) VALUES
  ('INCOME_CERT_2026', 'Income Certificate (2026–27)', 'renewal', false, true, NULL),
  ('FEE_RECEIPT_2026', 'Admission Fee Receipt (2026–27)', 'renewal', false, true, NULL),
  ('ADMISSION_LETTER', 'Admission Confirmation Letter', 'common', true, true, NULL),
  ('DOMICILE_CERT', 'Domicile Certificate', 'common', true, true, NULL),
  ('SSC_MARKSHEET', 'SSC Marksheet', 'common', true, true, NULL),
  ('HSC_MARKSHEET', 'HSC Marksheet', 'common', true, true, NULL),
  ('HSC_LC', 'HSC Leaving Certificate', 'common', true, true, NULL),
  ('PARENT_DECLARATION', 'Parent/Guardian Beneficiary Declaration', 'common', true, true, NULL),
  ('RATION_CARD', 'Ration Card', 'common', true, true, NULL),
  ('EWS_CERT', 'EWS Certificate', 'category', true, true, ARRAY['EWS']),
  ('CASTE_CERT', 'Caste Certificate', 'category', true, true, ARRAY['SC','ST','OBC','SEBC','VJNT','SBC']),
  ('CASTE_VALIDITY', 'Caste Validity Certificate', 'category', true, true, ARRAY['ST']),
  ('NCL_CERT', 'Non-Creamy Layer Certificate', 'category', true, true, ARRAY['OBC','SEBC','VJNT','SBC']),
  ('GAP_CERT', 'Gap Certificate', 'conditional', false, false, NULL),
  ('DEATH_CERT', 'Father/Guardian Death Certificate', 'conditional', true, false, NULL),
  ('HOSTELLER_CERT', 'Hosteller Certificate', 'conditional', false, false, NULL),
  ('SY_FY_MARKSHEET', 'SY-FY Summer Exam Marksheet', 'academic', true, false, NULL),
  ('TY_MARKSHEETS', 'TY-FY & SY Summer Exam Marksheets', 'academic', true, false, NULL)
ON CONFLICT (doc_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS scholardesk.document_uploads (
  id bigserial PRIMARY KEY,
  erp_student_id text NOT NULL REFERENCES scholardesk.students (erp_student_id) ON DELETE CASCADE,
  doc_code text NOT NULL,
  title text NOT NULL,
  academic_year text NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  is_current boolean NOT NULL DEFAULT true,
  file_name text NOT NULL,
  content_type text NOT NULL CHECK (content_type = 'application/pdf'),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 262144),
  sha256_hex text NOT NULL,
  storage_key text NOT NULL UNIQUE,
  certificate_number text,
  issued_date date,
  valid_until date,
  original_scan_confirmed boolean NOT NULL DEFAULT true,
  verification_status text NOT NULL DEFAULT 'pending_review' CHECK (
    verification_status IN ('pending_review', 'verified', 'returned', 'invalid', 'expired')
  ),
  verification_remarks text,
  verified_by_subject text,
  verified_at timestamptz,
  uploaded_by_subject text NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (erp_student_id, doc_code, academic_year, version)
);

CREATE TABLE IF NOT EXISTS scholardesk.income_certificate_records (
  id bigserial PRIMARY KEY,
  erp_student_id text NOT NULL REFERENCES scholardesk.students (erp_student_id) ON DELETE CASCADE,
  academic_year text NOT NULL,
  upload_id bigint REFERENCES scholardesk.document_uploads (id) ON DELETE SET NULL,
  certificate_number text,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  valid_until date,
  verification_status text NOT NULL DEFAULT 'pending_review' CHECK (
    verification_status IN ('pending_review', 'verified', 'returned', 'invalid', 'expired')
  ),
  UNIQUE (erp_student_id, academic_year)
);

CREATE TABLE IF NOT EXISTS scholardesk.document_audit_log (
  id bigserial PRIMARY KEY,
  erp_student_id text NOT NULL,
  doc_code text NOT NULL,
  upload_id bigint,
  actor_subject text NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS doc_uploads_student_year_idx
  ON scholardesk.document_uploads (erp_student_id, academic_year, is_current);
CREATE INDEX IF NOT EXISTS doc_audit_student_idx
  ON scholardesk.document_audit_log (erp_student_id, created_at DESC);

COMMIT;
