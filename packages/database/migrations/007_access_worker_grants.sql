-- Minimal grants for ACCESS-03 (Users & access admin view) on the restricted Worker role.
-- Grants only non-sensitive profile columns from neon_auth."user" (no session/token/credential columns).
-- Safe to re-run; only applies when the role exists (skipped in PGlite unit tests).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scholardesk_worker') THEN
    GRANT INSERT, UPDATE ON TABLE scholardesk.accounts TO scholardesk_worker;
    GRANT USAGE ON SCHEMA neon_auth TO scholardesk_worker;
    GRANT SELECT (id, name, email, "createdAt") ON TABLE neon_auth."user" TO scholardesk_worker;
  END IF;
END
$$;
