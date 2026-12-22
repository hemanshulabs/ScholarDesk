BEGIN;

ALTER TABLE scholardesk.accounts
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS scholardesk.account_audit_log (
  id bigserial PRIMARY KEY,
  actor_issuer text NOT NULL CHECK (actor_issuer <> ''),
  actor_subject text NOT NULL CHECK (actor_subject <> ''),
  target_issuer text NOT NULL CHECK (target_issuer <> ''),
  target_subject text NOT NULL CHECK (target_subject <> ''),
  action text NOT NULL CHECK (
    action IN (
      'account.role_assigned',
      'account.role_changed',
      'account.enabled',
      'account.disabled',
      'account.updated'
    )
  ),
  previous_role text CHECK (previous_role IS NULL OR previous_role IN ('student', 'verifier', 'hod', 'admin')),
  next_role text NOT NULL CHECK (next_role IN ('student', 'verifier', 'hod', 'admin')),
  previous_enabled boolean,
  next_enabled boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS account_audit_log_created_at_idx
  ON scholardesk.account_audit_log (created_at DESC);

COMMIT;
