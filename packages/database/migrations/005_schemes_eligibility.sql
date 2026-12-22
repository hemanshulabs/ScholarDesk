BEGIN;

CREATE TABLE IF NOT EXISTS scholardesk.scholarship_schemes (
  id bigserial PRIMARY KEY,
  scheme_code text NOT NULL,
  academic_year text NOT NULL,
  name text NOT NULL,
  department text NOT NULL,
  categories text[] NOT NULL CHECK (array_length(categories, 1) >= 1),
  income_limit integer NOT NULL CHECK (income_limit >= 0),
  income_comparison text NOT NULL CHECK (income_comparison IN ('lte', 'gt')),
  min_admission_year integer,
  max_admission_year integer,
  requires_ncl boolean NOT NULL DEFAULT false,
  required_doc_codes text[] NOT NULL DEFAULT ARRAY['INCOME_CERT_2026', 'FEE_RECEIPT_2026'],
  tuition_fee_girls integer NOT NULL DEFAULT 0 CHECK (tuition_fee_girls BETWEEN 0 AND 100),
  tuition_fee_boys integer NOT NULL DEFAULT 0 CHECK (tuition_fee_boys BETWEEN 0 AND 100),
  exam_fee_girls integer NOT NULL DEFAULT 0 CHECK (exam_fee_girls BETWEEN 0 AND 100),
  exam_fee_boys integer NOT NULL DEFAULT 0 CHECK (exam_fee_boys BETWEEN 0 AND 100),
  development_fee integer NOT NULL DEFAULT 0 CHECK (development_fee BETWEEN 0 AND 100),
  maintenance_allowance integer NOT NULL DEFAULT 0 CHECK (maintenance_allowance >= 0),
  maintenance_is_up_to boolean NOT NULL DEFAULT false,
  notes text,
  reference_only boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true,
  updated_by_subject text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scheme_code, academic_year)
);

CREATE TABLE IF NOT EXISTS scholardesk.eligibility_evaluations (
  id bigserial PRIMARY KEY,
  erp_student_id text NOT NULL REFERENCES scholardesk.students (erp_student_id) ON DELETE CASCADE,
  academic_year text NOT NULL,
  scheme_code text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('eligible', 'conditional', 'not_eligible')),
  missing_doc_codes text[] NOT NULL DEFAULT ARRAY[]::text[],
  reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (erp_student_id, academic_year, scheme_code)
);

CREATE INDEX IF NOT EXISTS scholarship_schemes_year_idx
  ON scholardesk.scholarship_schemes (academic_year, active);

-- Seed all 14 SRS §7.1–§7.4 reference schemes for A.Y. 2026-27 (pending CONF-05 confirmation).
INSERT INTO scholardesk.scholarship_schemes (
  scheme_code, academic_year, name, department, categories,
  income_limit, income_comparison, requires_ncl, required_doc_codes,
  tuition_fee_girls, tuition_fee_boys, exam_fee_girls, exam_fee_boys,
  development_fee, maintenance_allowance, maintenance_is_up_to, notes, reference_only, active
) VALUES
  ('SCH-01', '2026-27', 'Dr. Panjabrao Deshmukh Vastigruh Nirvah Bhatta Yojna', 'Directorate of Technical Education', ARRAY['EBC','EWS','SEBC'], 800000, 'lte', false, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','DOMICILE_CERT'], 0, 0, 0, 0, 0, 51000, true, 'Hostel maintenance allowance up to ₹51,000; subject to CONF-05.', true, true),
  ('SCH-02', '2026-27', 'Rajarshi Chhatrapati Shahu Maharaj Shikshan Shulk Shishyavrutti (EBC/EWS)', 'Directorate of Technical Education', ARRAY['OPEN','EBC','EWS'], 800000, 'lte', false, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','DOMICILE_CERT'], 100, 50, 100, 50, 0, 0, false, 'SRS lists Open category for EBC/EWS; confirm mapping under CONF-05.', true, true),
  ('SCH-03', '2026-27', 'Rajarshi Chhatrapati Shahu Maharaj Shikshan Shulk Shishyavrutti (SEBC)', 'Directorate of Technical Education', ARRAY['OPEN','SEBC'], 800000, 'lte', true, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','DOMICILE_CERT','NCL_CERT'], 100, 50, 100, 50, 0, 0, false, 'Requires Non-Creamy Layer Certificate; confirm Open/SEBC mapping under CONF-05.', true, true),
  ('SCH-04', '2026-27', 'Scholarship for Students of Minority Communities', 'Directorate of Technical Education', ARRAY['MINORITY'], 800000, 'lte', false, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','DOMICILE_CERT'], 0, 0, 0, 0, 0, 25000, false, 'Confirm minority criteria under CONF-05.', true, true),
  ('SCH-05', '2026-27', 'Government of India Post-Matric Scholarship (SC)', 'Social Justice and Special Assistance Department', ARRAY['SC'], 250000, 'lte', false, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','DOMICILE_CERT'], 100, 100, 100, 100, 100, 5500, false, NULL, true, true),
  ('SCH-06', '2026-27', 'Post-Matric Tuition Fee and Examination Fee (SC Freeship)', 'Social Justice and Special Assistance Department', ARRAY['SC'], 250000, 'gt', false, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','DOMICILE_CERT'], 100, 100, 100, 100, 100, 0, false, NULL, true, true),
  ('SCH-07', '2026-27', 'Post-Matric Scholarship Scheme (ST)', 'Tribal Development Department', ARRAY['ST'], 250000, 'lte', false, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','CASTE_VALIDITY','DOMICILE_CERT'], 100, 100, 100, 100, 100, 5500, false, NULL, true, true),
  ('SCH-08', '2026-27', 'Tuition Fee and Examination Fee for Tribal Students (ST Freeship)', 'Tribal Development Department', ARRAY['ST'], 250000, 'gt', false, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','CASTE_VALIDITY','DOMICILE_CERT'], 100, 100, 100, 100, 100, 0, false, NULL, true, true),
  ('SCH-09', '2026-27', 'Post-Matric Scholarship to OBC Students', 'VJNT, OBC and SBC Welfare Department', ARRAY['OBC'], 250000, 'lte', true, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','NCL_CERT','DOMICILE_CERT'], 100, 50, 100, 50, 0, 1700, false, NULL, true, true),
  ('SCH-10', '2026-27', 'Post-Matric Scholarship to VJNT Students', 'VJNT, OBC and SBC Welfare Department', ARRAY['VJNT'], 250000, 'lte', true, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','NCL_CERT','DOMICILE_CERT'], 100, 100, 100, 100, 0, 1700, false, 'Confirm MNT vs VJNT label under CONF-05.', true, true),
  ('SCH-11', '2026-27', 'Post-Matric Scholarship to SBC Students', 'VJNT, OBC and SBC Welfare Department', ARRAY['SBC'], 250000, 'lte', true, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','NCL_CERT','DOMICILE_CERT'], 100, 100, 100, 100, 0, 1700, false, NULL, true, true),
  ('SCH-12', '2026-27', 'Tuition Fees and Examination Fees to OBC Students (Freeship)', 'VJNT, OBC and SBC Welfare Department', ARRAY['OBC'], 250000, 'gt', true, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','NCL_CERT','DOMICILE_CERT'], 100, 50, 100, 50, 0, 0, false, NULL, true, true),
  ('SCH-13', '2026-27', 'Tuition Fees and Examination Fees to SBC Students (Freeship)', 'VJNT, OBC and SBC Welfare Department', ARRAY['SBC'], 250000, 'gt', true, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','NCL_CERT','DOMICILE_CERT'], 100, 100, 100, 100, 0, 0, false, NULL, true, true),
  ('SCH-14', '2026-27', 'Tuition Fees and Examination Fees to VJNT Students (Freeship)', 'VJNT, OBC and SBC Welfare Department', ARRAY['VJNT'], 250000, 'gt', true, ARRAY['INCOME_CERT_2026','FEE_RECEIPT_2026','CASTE_CERT','NCL_CERT','DOMICILE_CERT'], 100, 100, 100, 100, 0, 0, false, 'Confirm MNT vs VJNT label under CONF-05.', true, true)
ON CONFLICT (scheme_code, academic_year) DO NOTHING;

COMMIT;
