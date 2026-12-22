BEGIN;

CREATE SCHEMA IF NOT EXISTS scholardesk;

CREATE TABLE IF NOT EXISTS scholardesk.accounts (
  issuer text NOT NULL CHECK (issuer <> ''),
  subject text NOT NULL CHECK (subject <> ''),
  role text NOT NULL CHECK (role IN ('student', 'verifier', 'hod', 'admin')),
  enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (issuer, subject)
);

CREATE TABLE IF NOT EXISTS scholardesk.academic_years (
  start_year integer PRIMARY KEY CHECK (start_year BETWEEN 1900 AND 9998),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  CHECK (ends_on > starts_on AND extract(year FROM starts_on) = start_year)
);

COMMIT;
