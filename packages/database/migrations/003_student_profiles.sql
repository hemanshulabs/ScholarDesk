BEGIN;

CREATE TABLE IF NOT EXISTS scholardesk.students (
  erp_student_id text PRIMARY KEY CHECK (erp_student_id <> ''),
  issuer text,
  account_subject text,
  full_name text NOT NULL CHECK (full_name <> ''),
  email text,
  phone text,
  date_of_birth date,
  gender text NOT NULL CHECK (gender IN ('girl', 'boy', 'other')),
  admission_number text NOT NULL UNIQUE,
  admission_year integer NOT NULL CHECK (admission_year BETWEEN 1990 AND 2100),
  admission_type text NOT NULL DEFAULT 'CAP',
  course text NOT NULL,
  department text NOT NULL,
  academic_year text NOT NULL,
  year_of_study text NOT NULL CHECK (year_of_study IN ('FY', 'SY', 'TY')),
  category text NOT NULL,
  sub_category text,
  family_income integer NOT NULL CHECK (family_income >= 0),
  income_source text NOT NULL DEFAULT 'erp',
  source text NOT NULL DEFAULT 'synthetic-erp',
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'flagged')),
  verification_remarks text,
  verified_by_subject text,
  verified_at timestamptz,
  erp_synced_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (issuer, account_subject)
);

CREATE TABLE IF NOT EXISTS scholardesk.student_academic_records (
  id bigserial PRIMARY KEY,
  erp_student_id text NOT NULL REFERENCES scholardesk.students (erp_student_id) ON DELETE CASCADE,
  academic_year text NOT NULL,
  semester text NOT NULL,
  exam_name text NOT NULL,
  percentage numeric(5, 2) CHECK (percentage IS NULL OR (percentage >= 0 AND percentage <= 100)),
  result_status text NOT NULL,
  UNIQUE (erp_student_id, academic_year, semester)
);

CREATE TABLE IF NOT EXISTS scholardesk.student_erp_documents (
  id bigserial PRIMARY KEY,
  erp_student_id text NOT NULL REFERENCES scholardesk.students (erp_student_id) ON DELETE CASCADE,
  doc_code text NOT NULL,
  title text NOT NULL,
  doc_type text NOT NULL,
  academic_year text NOT NULL,
  source text NOT NULL DEFAULT 'erp',
  permanent boolean NOT NULL DEFAULT true,
  locked boolean NOT NULL DEFAULT true,
  verification_status text NOT NULL CHECK (verification_status IN ('verified', 'pending', 'expired', 'missing')),
  certificate_number text,
  issued_date date,
  valid_until date,
  storage_ref text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (erp_student_id, doc_code, academic_year)
);

CREATE TABLE IF NOT EXISTS scholardesk.erp_sync_log (
  id bigserial PRIMARY KEY,
  mode text NOT NULL,
  actor_subject text NOT NULL,
  students_synced integer NOT NULL DEFAULT 0,
  documents_synced integer NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('ok', 'error')),
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS students_department_idx ON scholardesk.students (department);
CREATE INDEX IF NOT EXISTS students_category_idx ON scholardesk.students (category);
CREATE INDEX IF NOT EXISTS students_verification_idx ON scholardesk.students (verification_status);
CREATE INDEX IF NOT EXISTS erp_sync_log_created_idx ON scholardesk.erp_sync_log (created_at DESC);

COMMIT;
