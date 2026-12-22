-- Least-privilege grants for the restricted Cloudflare Worker role (scholardesk_worker).
-- Safe to re-run; only applies when the role exists (skipped in PGlite unit tests).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scholardesk_worker') THEN
    GRANT USAGE ON SCHEMA scholardesk TO scholardesk_worker;

    -- Read-only reference table.
    GRANT SELECT ON TABLE scholardesk.document_master TO scholardesk_worker;

    -- Append-only audit/sync logs (no UPDATE, no DELETE).
    GRANT SELECT, INSERT ON TABLE
      scholardesk.account_audit_log,
      scholardesk.document_audit_log,
      scholardesk.erp_sync_log
    TO scholardesk_worker;

    -- Operational tables for Phase 2 & Phase 3 (no DELETE).
    GRANT SELECT, INSERT, UPDATE ON TABLE
      scholardesk.students,
      scholardesk.student_academic_records,
      scholardesk.student_erp_documents,
      scholardesk.document_uploads,
      scholardesk.income_certificate_records,
      scholardesk.scholarship_schemes,
      scholardesk.eligibility_evaluations
    TO scholardesk_worker;

    -- Sequences for bigserial columns.
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA scholardesk TO scholardesk_worker;
  END IF;
END
$$;
