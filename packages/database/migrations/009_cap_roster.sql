CREATE TABLE IF NOT EXISTS scholardesk.cap_roster (
  application_id text PRIMARY KEY,
  full_name text NOT NULL,
  merit_no integer NOT NULL,
  merit_percent numeric NOT NULL CHECK (merit_percent BETWEEN 0 AND 100),
  gender text NOT NULL CHECK (gender IN ('M','F')),
  technical text NOT NULL CHECK (technical IN ('Y','N')),
  category text NOT NULL,
  seat_type text NOT NULL,
  academic_year text NOT NULL,
  issuer text,
  account_subject text,
  confirmed_category text,
  UNIQUE (issuer, account_subject),
  FOREIGN KEY (issuer, account_subject) REFERENCES scholardesk.accounts(issuer, subject)
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'scholardesk_worker') THEN
    GRANT SELECT, INSERT, UPDATE ON scholardesk.cap_roster TO scholardesk_worker;
    GRANT SELECT ("emailVerified") ON neon_auth."user" TO scholardesk_worker;
  END IF;
END
$$;
