import { useCallback, useEffect, useState } from "react";
import type { User } from "oidc-client-ts";
import { auth, restoreSignIn } from "./auth";

type Role = "student" | "verifier" | "hod" | "admin";
type AccountStatus = "pending" | "active" | "disabled";

type AccountRow = {
  issuer: string;
  subject: string;
  name: string | null;
  email: string | null;
  role: Role | null;
  enabled: boolean | null;
  status: AccountStatus;
  createdAt: string | null;
  updatedAt: string | null;
};

type AccountSummary = { total: number; pending: number; active: number; disabled: number };

type AuditRow = {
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
};

const ROLE_LABELS: Record<Role, string> = {
  student: "Student",
  verifier: "Verifier",
  hod: "HOD",
  admin: "Administrator",
};

const ACTION_LABELS: Record<string, string> = {
  "account.role_assigned": "Role assigned",
  "account.role_changed": "Role changed",
  "account.enabled": "Account enabled",
  "account.disabled": "Account disabled",
  "account.updated": "Account updated",
};

function shortSubject(subject: string): string {
  return subject.length > 12 ? `${subject.slice(0, 8)}…` : subject;
}

export function AccountsView({ onUserChange }: { onUserChange?: (signedIn: boolean) => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [accessState, setAccessState] = useState<"checking" | "signed_out" | "pending" | "disabled" | "non_admin" | "admin">("checking");
  const [myRole, setMyRole] = useState<Role | null>(null);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [summary, setSummary] = useState<AccountSummary>({ total: 0, pending: 0, active: 0, disabled: 0 });
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [draftRoles, setDraftRoles] = useState<Record<string, Role>>({});
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: "neutral" | "error" | "success" } | null>(null);

  const loadData = useCallback(async (token: string, opts?: { q?: string; status?: string; role?: string }) => {
    const params = new URLSearchParams();
    if (opts?.q?.trim()) params.set("q", opts.q.trim());
    if (opts?.status) params.set("status", opts.status);
    if (opts?.role) params.set("role", opts.role);
    const qs = params.toString() ? `?${params.toString()}` : "";

    const [listRes, auditRes] = await Promise.all([
      fetch(`/api/admin/accounts${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      }),
      fetch("/api/admin/accounts/audit", {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      }),
    ]);

    if (!listRes.ok || !auditRes.ok) {
      throw new Error("Could not load user accounts. Try again.");
    }
    const listData = await listRes.json() as { accounts: AccountRow[]; summary: AccountSummary };
    const auditData = await auditRes.json() as { entries: AuditRow[] };
    setAccounts(listData.accounts);
    setSummary(listData.summary);
    setAudit(auditData.entries);
    setDraftRoles((prev) => {
      const next = { ...prev };
      for (const acc of listData.accounts) {
        next[acc.subject] = acc.role ?? "student";
      }
      return next;
    });
  }, []);

  const verifySession = useCallback(async (account: User | null) => {
    if (!account || account.expired) {
      setUser(null);
      setAccessState("signed_out");
      onUserChange?.(false);
      return;
    }
    setUser(account);
    setAccessState("checking");
    setFeedback(null);

    try {
      const meRes = await fetch("/api/me", {
        headers: { Authorization: `Bearer ${account.access_token}` },
        signal: AbortSignal.timeout(8000),
      });
      const meBody = await meRes.json().catch(() => ({})) as { role?: Role; status?: AccountStatus; error?: string };

      if (meRes.status === 401) {
        await auth?.removeUser();
        setUser(null);
        setAccessState("signed_out");
        onUserChange?.(false);
        return;
      }
      if (meRes.status === 403) {
        onUserChange?.(false);
        setAccessState(meBody.status === "disabled" ? "disabled" : "pending");
        return;
      }
      if (!meRes.ok || !meBody.role) {
        throw new Error("Could not verify your account status.");
      }

      setMyRole(meBody.role);
      if (meBody.role !== "admin") {
        onUserChange?.(false);
        setAccessState("non_admin");
        return;
      }
      await loadData(account.access_token, { q: query, status: statusFilter, role: roleFilter });
      setAccessState("admin");
      onUserChange?.(true);
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Could not check access status.", tone: "error" });
      setAccessState("pending");
    }
  }, [loadData, onUserChange, query, roleFilter, statusFilter]);

  useEffect(() => {
    if (!auth) {
      setAccessState("signed_out");
      return;
    }
    let active = true;
    const removeListener = auth.events.addAccessTokenExpired(() => {
      setUser(null);
      setAccessState("signed_out");
      onUserChange?.(false);
      setFeedback({ text: "Your session expired. Sign in again.", tone: "error" });
    });
    void restoreSignIn().then((account) => {
      if (active) return verifySession(account);
    }).catch(() => {
      if (active) setAccessState("signed_out");
    });
    return () => {
      active = false;
      removeListener();
    };
  // Only run initial session restore once on mount.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (accessState !== "admin" || !user) return;
    const timer = setTimeout(() => {
      void loadData(user.access_token, { q: query, status: statusFilter, role: roleFilter }).catch((err) => {
        setFeedback({ text: err instanceof Error ? err.message : "Could not refresh accounts.", tone: "error" });
      });
    }, 150);
    return () => clearTimeout(timer);
  }, [accessState, loadData, query, roleFilter, statusFilter, user]);

  async function signIn() {
    try {
      await auth?.signinRedirect();
    } catch {
      setFeedback({ text: "The identity provider is unavailable. Try again.", tone: "error" });
    }
  }

  async function signOut() {
    setUser(null);
    setAccounts([]);
    setAudit([]);
    setMyRole(null);
    setAccessState("signed_out");
    onUserChange?.(false);
    setFeedback({ text: "Signed out of ScholarDesk.", tone: "neutral" });
    await auth?.removeUser();
  }

  async function saveAccount(acc: AccountRow, nextRole: Role, nextEnabled: boolean) {
    if (!user) return;
    setBusyKey(acc.subject);
    setFeedback(null);
    try {
      const response = await fetch(`/api/admin/accounts/${encodeURIComponent(acc.subject)}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${user.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role: nextRole, enabled: nextEnabled }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) {
        setFeedback({ text: data.error ?? "Could not update account.", tone: "error" });
        return;
      }
      await loadData(user.access_token, { q: query, status: statusFilter, role: roleFilter });
      setFeedback({
        text: `${acc.name ?? acc.email ?? shortSubject(acc.subject)} updated (${ROLE_LABELS[nextRole]}, ${nextEnabled ? "active" : "disabled"}).`,
        tone: "success",
      });
    } catch {
      setFeedback({ text: "The service is unavailable. Try again.", tone: "error" });
    } finally {
      setBusyKey(null);
    }
  }

  if (accessState === "checking") {
    return (
      <div className="surface">
        <p role="status" className="cell-sub">Checking account permissions…</p>
      </div>
    );
  }

  if (accessState === "signed_out") {
    return (
      <div className="surface" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h3>Administrator sign-in required</h3>
          <p className="cell-sub">Sign in with your ScholarDesk administrator account to manage user roles and approvals.</p>
        </div>
        {auth && <button className="btn" type="button" onClick={signIn}>Sign in</button>}
      </div>
    );
  }

  if (accessState === "pending" || accessState === "disabled") {
    const isDisabled = accessState === "disabled";
    return (
      <div className="surface" style={{ maxWidth: 520, display: "flex", flexDirection: "column", gap: 14 }}>
        <h2>{isDisabled ? "Account disabled" : "Pending approval"}</h2>
        <p className="cell-sub" style={{ fontSize: 14, color: "var(--ink-secondary)", lineHeight: 1.5 }}>
          {isDisabled
            ? "Your ScholarDesk access has been disabled by an administrator. Contact the Scholarship Section if you need access restored."
            : "Your account is signed in, but an administrator has not assigned a ScholarDesk role yet. Try again once approved."}
        </p>
        {feedback && <div className={`feedback ${feedback.tone}`} role="alert">{feedback.text}</div>}
        <div className="action-row" style={{ marginTop: 4 }}>
          <button className="btn" type="button" onClick={() => void verifySession(user)}>Check status again</button>
          <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  if (accessState === "non_admin") {
    return (
      <div className="surface" style={{ maxWidth: 520, display: "flex", flexDirection: "column", gap: 14 }}>
        <h2>Administrator access required</h2>
        <p className="cell-sub" style={{ fontSize: 14, color: "var(--ink-secondary)" }}>
          You are signed in as <strong>{myRole ? ROLE_LABELS[myRole] : "User"}</strong>. Only administrators can manage accounts and permissions.
        </p>
        <div className="action-row" style={{ marginTop: 4 }}>
          <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  const currentSubject = user?.profile.sub;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="metrics-grid">
        <div className="surface">
          <div className="metric-value accent">{summary.total}</div>
          <div className="metric-label">Total users</div>
        </div>
        <div className="surface">
          <div className="metric-value" style={{ color: "var(--warning)" }}>{summary.pending}</div>
          <div className="metric-label">Pending approval</div>
        </div>
        <div className="surface">
          <div className="metric-value" style={{ color: "var(--success)" }}>{summary.active}</div>
          <div className="metric-label">Active</div>
        </div>
        <div className="surface">
          <div className="metric-value" style={{ color: "var(--danger)" }}>{summary.disabled}</div>
          <div className="metric-label">Disabled</div>
        </div>
      </div>

      <div className="filter-bar">
        <input
          type="search"
          placeholder="Search name, email, or user ID…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="pending">Pending approval</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role">
          <option value="">All roles</option>
          <option value="unassigned">Unassigned</option>
          <option value="student">Student</option>
          <option value="verifier">Verifier</option>
          <option value="hod">HOD</option>
          <option value="admin">Administrator</option>
        </select>
      </div>

      {feedback && <div className={`feedback ${feedback.tone}`} role="status">{feedback.text}</div>}

      <div className="surface flush">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>User</th>
                <th>Status</th>
                <th>Role</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {accounts.length === 0 && (
                <tr><td colSpan={4} className="cell-sub">No matching users.</td></tr>
              )}
              {accounts.map((acc) => {
                const isSelf = acc.subject === currentSubject;
                const selectedRole = draftRoles[acc.subject] ?? acc.role ?? "student";
                const isBusy = busyKey === acc.subject;
                const roleChanged = acc.role !== null && selectedRole !== acc.role;

                return (
                  <tr key={acc.subject}>
                    <td>
                      <div className="cell-title">
                        {acc.name || "Unnamed user"}
                        {isSelf && <span className="cell-sub" style={{ fontWeight: 500, marginLeft: 8 }}>You</span>}
                      </div>
                      <div className="cell-sub">{acc.email || "No email"} · {shortSubject(acc.subject)}</div>
                    </td>
                    <td>
                      <span
                        className={`status-text ${
                          acc.status === "active"
                            ? "status-approved"
                            : acc.status === "disabled"
                            ? "status-rejected"
                            : "status-pending"
                        }`}
                      >
                        {acc.status === "pending" ? "Pending approval" : acc.status === "active" ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td style={{ minWidth: 160 }}>
                      <select
                        value={selectedRole}
                        disabled={isBusy || isSelf}
                        aria-label={`Role for ${acc.name ?? acc.email ?? acc.subject}`}
                        onChange={(e) => setDraftRoles((prev) => ({ ...prev, [acc.subject]: e.target.value as Role }))}
                      >
                        <option value="student">Student</option>
                        <option value="verifier">Verifier</option>
                        <option value="hod">HOD</option>
                        <option value="admin">Administrator</option>
                      </select>
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {isSelf ? (
                        <span className="cell-sub">Protected</span>
                      ) : acc.status === "pending" ? (
                        <button
                          className="btn btn-sm"
                          type="button"
                          disabled={isBusy}
                          onClick={() => void saveAccount(acc, selectedRole, true)}
                        >
                          Approve
                        </button>
                      ) : (
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            disabled={isBusy || !roleChanged}
                            onClick={() => void saveAccount(acc, selectedRole, Boolean(acc.enabled))}
                          >
                            Save role
                          </button>
                          <button
                            className={acc.enabled ? "btn btn-danger btn-sm" : "btn btn-sm"}
                            type="button"
                            disabled={isBusy}
                            onClick={() => void saveAccount(acc, acc.role ?? selectedRole, !acc.enabled)}
                          >
                            {acc.enabled ? "Disable" : "Enable"}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="surface flush">
        <div style={{ padding: "16px 18px", borderBottom: "1px solid var(--border)" }}>
          <h3>Permission audit history</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Target</th>
                <th>Action</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {audit.length === 0 && (
                <tr><td colSpan={5} className="cell-sub">No permission changes recorded yet.</td></tr>
              )}
              {audit.map((entry) => (
                <tr key={entry.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{entry.createdAt.slice(0, 16).replace("T", " ")}</td>
                  <td>{entry.actorName ?? shortSubject(entry.actorSubject)}</td>
                  <td>
                    <div className="cell-title" style={{ fontSize: 13 }}>{entry.targetName ?? shortSubject(entry.targetSubject)}</div>
                    {entry.targetEmail && <div className="cell-sub">{entry.targetEmail}</div>}
                  </td>
                  <td>{ACTION_LABELS[entry.action] ?? entry.action}</td>
                  <td className="cell-sub">
                    {entry.previousRole ? ROLE_LABELS[entry.previousRole] : "Pending"} → {ROLE_LABELS[entry.nextRole]}
                    {entry.previousEnabled !== null && entry.previousEnabled !== entry.nextEnabled
                      ? ` (${entry.nextEnabled ? "enabled" : "disabled"})`
                      : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
