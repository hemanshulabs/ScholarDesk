import { roles, type Role } from "./foundation.ts";

export type AccountStatus = "pending" | "active" | "disabled";

export interface AccountRecord {
  issuer: string;
  subject: string;
  name: string | null;
  email: string | null;
  role: Role | null;
  enabled: boolean | null;
  status: AccountStatus;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface AccountAuditRecord {
  id: string;
  actorSubject: string;
  actorName: string | null;
  targetSubject: string;
  targetName: string | null;
  targetEmail: string | null;
  action: string;
  previousRole: Role | null;
  nextRole: Role;
  previousEnabled: boolean | null;
  nextEnabled: boolean;
  createdAt: string;
}

export interface AccountSummary {
  total: number;
  pending: number;
  active: number;
  disabled: number;
}

export type AccountUpdateResult =
  | { ok: true; account: AccountRecord }
  | { ok: false; status: 400 | 404 | 409; error: string };

export interface AccountStore {
  findAccountState(issuer: string, subject: string): Promise<{ role: Role; enabled: boolean } | null>;
  listAccounts(issuer: string, filters?: { q?: string; role?: string; status?: string }): Promise<{
    accounts: AccountRecord[];
    summary: AccountSummary;
  }>;
  updateAccount(params: {
    actorIssuer: string;
    actorSubject: string;
    targetIssuer: string;
    targetSubject: string;
    role: Role;
    enabled: boolean;
  }): Promise<AccountUpdateResult>;
  listAudit(issuer: string): Promise<AccountAuditRecord[]>;
}

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && roles.includes(value as Role);
}

function deriveStatus(role: Role | null, enabled: boolean | null): AccountStatus {
  if (role === null) return "pending";
  return enabled ? "active" : "disabled";
}

function deriveAction(
  prevRole: Role | null,
  prevEnabled: boolean | null,
  nextRole: Role,
  nextEnabled: boolean,
): string {
  if (prevRole === null) return "account.role_assigned";
  if (prevEnabled !== nextEnabled && prevRole === nextRole) {
    return nextEnabled ? "account.enabled" : "account.disabled";
  }
  if (prevRole !== nextRole && prevEnabled === nextEnabled) {
    return "account.role_changed";
  }
  return "account.updated";
}

export function postgresAccountStore(
  query: (text: string, values: unknown[]) => Promise<Record<string, unknown>[]>,
): AccountStore {
  function mapAccount(row: Record<string, unknown>, issuer: string): AccountRecord {
    const role = isRole(row.role) ? row.role : null;
    const enabled = typeof row.enabled === "boolean" ? row.enabled : null;
    return {
      issuer: String(row.issuer ?? issuer),
      subject: String(row.subject),
      name: row.name ? String(row.name) : null,
      email: row.email ? String(row.email) : null,
      role,
      enabled,
      status: deriveStatus(role, enabled),
      createdAt: row.created_at ? String(row.created_at) : null,
      updatedAt: row.updated_at ? String(row.updated_at) : null,
    };
  }

  return {
    async findAccountState(issuer, subject) {
      const [row] = await query(
        "SELECT role, enabled FROM scholardesk.accounts WHERE issuer = $1 AND subject = $2",
        [issuer, subject],
      );
      if (!row || !isRole(row.role) || typeof row.enabled !== "boolean") return null;
      return { role: row.role, enabled: row.enabled };
    },

    async listAccounts(issuer, filters = {}) {
      const rows = await query(
        `SELECT
           COALESCE(a.issuer, $1) AS issuer,
           COALESCE(u.id::text, a.subject) AS subject,
           u.name,
           u.email,
           a.role,
           a.enabled,
           u."createdAt"::text AS created_at,
           a.updated_at::text AS updated_at
         FROM neon_auth."user" u
         FULL OUTER JOIN scholardesk.accounts a
           ON a.issuer = $1 AND a.subject = u.id::text
         WHERE u.id IS NOT NULL OR a.subject IS NOT NULL
         ORDER BY
           CASE
             WHEN a.role IS NULL THEN 0
             WHEN a.enabled THEN 1
             ELSE 2
           END,
           COALESCE(u."createdAt", a.updated_at) DESC NULLS LAST`,
        [issuer],
      );

      const all = rows.map((row) => mapAccount(row, issuer));
      const summary: AccountSummary = {
        total: all.length,
        pending: all.filter((a) => a.status === "pending").length,
        active: all.filter((a) => a.status === "active").length,
        disabled: all.filter((a) => a.status === "disabled").length,
      };

      const q = filters.q?.trim().toLowerCase() ?? "";
      const roleFilter = filters.role?.trim() ?? "";
      const statusFilter = filters.status?.trim() ?? "";

      const accounts = all.filter((item) => {
        if (statusFilter && item.status !== statusFilter) return false;
        if (roleFilter === "unassigned" && item.role !== null) return false;
        if (roleFilter && roleFilter !== "unassigned" && item.role !== roleFilter) return false;
        if (!q) return true;
        return (
          item.subject.toLowerCase().includes(q) ||
          (item.name?.toLowerCase().includes(q) ?? false) ||
          (item.email?.toLowerCase().includes(q) ?? false)
        );
      });

      return { accounts, summary };
    },

    async updateAccount({ actorIssuer, actorSubject, targetIssuer, targetSubject, role, enabled }) {
      const subject = targetSubject.trim();
      if (!subject || subject.length > 255) {
        return { ok: false, status: 400, error: "Provide a valid user subject ID." };
      }

      // Prevent administrator self-lockout.
      if (actorIssuer === targetIssuer && actorSubject === subject) {
        if (!enabled) {
          return { ok: false, status: 409, error: "You cannot disable your own administrator account." };
        }
        if (role !== "admin") {
          return { ok: false, status: 409, error: "You cannot remove your own administrator role." };
        }
      }

      const [prev] = await query(
        "SELECT role, enabled FROM scholardesk.accounts WHERE issuer = $1 AND subject = $2",
        [targetIssuer, subject],
      );
      const prevRole = prev && isRole(prev.role) ? prev.role : null;
      const prevEnabled = prev && typeof prev.enabled === "boolean" ? prev.enabled : null;

      // Require at least one enabled administrator account at all times.
      if (prevRole === "admin" && prevEnabled === true && (!enabled || role !== "admin")) {
        const [countRow] = await query(
          "SELECT count(*)::int AS count FROM scholardesk.accounts WHERE issuer = $1 AND role = 'admin' AND enabled = true",
          [targetIssuer],
        );
        if (Number(countRow?.count ?? 0) <= 1) {
          return { ok: false, status: 409, error: "At least one enabled administrator account is required." };
        }
      }

      const action = deriveAction(prevRole, prevEnabled, role, enabled);

      // Atomic upsert + audit log entry in one CTE statement (safe on Neon HTTP serverless and PGlite).
      const [row] = await query(
        `WITH upserted AS (
           INSERT INTO scholardesk.accounts (issuer, subject, role, enabled, updated_at)
           VALUES ($1, $2, $3, $4, now())
           ON CONFLICT (issuer, subject) DO UPDATE
             SET role = excluded.role,
                 enabled = excluded.enabled,
                 updated_at = now()
           RETURNING issuer, subject, role, enabled, updated_at::text AS updated_at
         ),
         logged AS (
           INSERT INTO scholardesk.account_audit_log (
             actor_issuer, actor_subject, target_issuer, target_subject,
             action, previous_role, next_role, previous_enabled, next_enabled
           )
           VALUES ($5, $6, $1, $2, $7, $8, $3, $9, $4)
           RETURNING id
         )
         SELECT
           up.issuer,
           up.subject,
           u.name,
           u.email,
           up.role,
           up.enabled,
           u."createdAt"::text AS created_at,
           up.updated_at
         FROM upserted up
         LEFT JOIN neon_auth."user" u ON u.id::text = up.subject
         CROSS JOIN logged`,
        [targetIssuer, subject, role, enabled, actorIssuer, actorSubject, action, prevRole, prevEnabled],
      );

      if (!row) {
        return { ok: false, status: 404, error: "Account could not be updated." };
      }
      return { ok: true, account: mapAccount(row, targetIssuer) };
    },

    async listAudit(issuer) {
      const rows = await query(
        `SELECT
           l.id::text,
           l.actor_subject,
           actor_u.name AS actor_name,
           l.target_subject,
           target_u.name AS target_name,
           target_u.email AS target_email,
           l.action,
           l.previous_role,
           l.next_role,
           l.previous_enabled,
           l.next_enabled,
           l.created_at::text AS created_at
         FROM scholardesk.account_audit_log l
         LEFT JOIN neon_auth."user" actor_u ON actor_u.id::text = l.actor_subject
         LEFT JOIN neon_auth."user" target_u ON target_u.id::text = l.target_subject
         WHERE l.target_issuer = $1
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT 100`,
        [issuer],
      );

      return rows.map((row) => ({
        id: String(row.id),
        actorSubject: String(row.actor_subject),
        actorName: row.actor_name ? String(row.actor_name) : null,
        targetSubject: String(row.target_subject),
        targetName: row.target_name ? String(row.target_name) : null,
        targetEmail: row.target_email ? String(row.target_email) : null,
        action: String(row.action),
        previousRole: isRole(row.previous_role) ? row.previous_role : null,
        nextRole: isRole(row.next_role) ? row.next_role : "student",
        previousEnabled: typeof row.previous_enabled === "boolean" ? row.previous_enabled : null,
        nextEnabled: Boolean(row.next_enabled),
        createdAt: String(row.created_at),
      }));
    },
  };
}
