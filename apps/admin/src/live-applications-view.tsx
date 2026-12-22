import { useCallback, useEffect, useState } from "react";
import type { User } from "oidc-client-ts";
import { auth, restoreSignIn } from "./auth";
import { DocumentsPanel } from "./documents-panel";

type Role = "student" | "verifier" | "hod" | "admin";
type AppStatus =
  | "draft"
  | "pending"
  | "under_verification"
  | "verified"
  | "approved"
  | "returned_for_correction"
  | "rejected";
type StaffAction = "start_review" | "verify" | "approve" | "return" | "reject";

type ApplicationRecord = {
  id: string;
  applicationCode: string;
  erpStudentId: string;
  studentName: string | null;
  department: string | null;
  yearOfStudy: string | null;
  academicYear: string;
  schemeCode: string;
  schemeName: string;
  status: AppStatus;
  studentNote: string | null;
  latestRemark: string | null;
  rejectionReason: string | null;
  missingDocCodes: string[];
  categorySnapshot: string;
  incomeSnapshot: number;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type ApplicationDetail = ApplicationRecord & {
  history: Array<{
    id: string;
    fromStatus: AppStatus | null;
    toStatus: AppStatus;
    actorSubject: string;
    actorRole: string;
    remarks: string | null;
    createdAt: string;
  }>;
  allowedActions: StaffAction[];
};

export type Summary = {
  total: number;
  draft: number;
  pending: number;
  underVerification: number;
  verified: number;
  approved: number;
  returnedForCorrection: number;
  rejected: number;
};

type AuditEntry = {
  id: string;
  applicationCode: string | null;
  erpStudentId: string | null;
  actorRole: string;
  action: string;
  previousStatus: string | null;
  nextStatus: string | null;
  remarks: string | null;
  createdAt: string;
};

const STATUS_LABEL: Record<AppStatus, string> = {
  draft: "Draft",
  pending: "Pending",
  under_verification: "Under Verification",
  verified: "Verified",
  approved: "Approved",
  returned_for_correction: "Returned for Correction",
  rejected: "Rejected",
};

function statusClass(status: AppStatus): string {
  if (status === "approved" || status === "verified") return "status-approved";
  if (status === "rejected") return "status-rejected";
  return "status-pending";
}

function inr(value: number): string {
  return `₹${value.toLocaleString("en-IN")}`;
}

const ACTION_META: Record<StaffAction, { label: string; className: string }> = {
  start_review: { label: "Start review", className: "btn" },
  verify: { label: "Mark verified", className: "btn" },
  approve: { label: "Approve application", className: "btn" },
  return: { label: "Return for correction", className: "btn btn-secondary" },
  reject: { label: "Reject application", className: "btn btn-danger" },
};

export function LiveApplicationsView({ onUserChange,onRole,overview,initialStatus="" }: {
  onUserChange?: (signedIn: boolean) => void;
  onRole?: (role: Role)=>void;
  overview?: (token:string,summary:Summary,role:Role)=>React.ReactNode;
  initialStatus?:string;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [gate, setGate] = useState<"checking" | "signed_out" | "pending" | "disabled" | "student_only" | "ready" | "error">("checking");
  const [applications, setApplications] = useState<ApplicationRecord[]>([]);
  const [summary, setSummary] = useState<Summary>({
    total: 0, draft: 0, pending: 0, underVerification: 0, verified: 0, approved: 0, returnedForCorrection: 0, rejected: 0,
  });
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [selected, setSelected] = useState<ApplicationDetail | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [yearFilter, setYearFilter] = useState("");
  const [remark, setRemark] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "neutral" | "error" | "success" } | null>(null);

  const loadQueue = useCallback(async (token: string, currentRole: Role, opts?: { q?: string; status?: string; year?: string }) => {
    const params = new URLSearchParams();
    if (opts?.q?.trim()) params.set("q", opts.q.trim());
    if (opts?.status) params.set("status", opts.status);
    if (opts?.year) params.set("academicYear", opts.year);
    const qs = params.toString() ? `?${params.toString()}` : "";

    const listRes = await fetch(`/api/staff/applications${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!listRes.ok) throw new Error("Could not load applications.");
    const data = await listRes.json() as { applications: ApplicationRecord[]; summary: Summary };
    setApplications(data.applications);
    setSummary(data.summary);

    if (!overview && (currentRole === "hod" || currentRole === "admin")) {
      const auditRes = await fetch("/api/staff/applications/audit", {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (auditRes.ok) {
        const auditData = await auditRes.json() as { entries: AuditEntry[] };
        setAudit(auditData.entries);
      }
    }
  }, []);

  const checkSession = useCallback(async (account: User | null) => {
    if (!account || account.expired) {
      setUser(null);
      setGate("signed_out");
      onUserChange?.(false);
      return;
    }
    setUser(account);
    setGate("checking");
    setFeedback(null);
    try {
      const meRes = await fetch("/api/me", {
        headers: { Authorization: `Bearer ${account.access_token}` },
        signal: AbortSignal.timeout(8000),
      });
      const meBody = await meRes.json().catch(() => ({})) as { role?: Role; status?: string };
      if (meRes.status === 401) {
        await auth?.removeUser();
        setUser(null);
        setGate("signed_out");
        onUserChange?.(false);
        return;
      }
      if (meRes.status === 403) {
        setGate(meBody.status === "disabled" ? "disabled" : "pending");
        onUserChange?.(false);
        return;
      }
      if (!meRes.ok || !meBody.role) throw new Error("Could not verify account.");
      setRole(meBody.role);

      if (meBody.role === "student") {
        onUserChange?.(false);
        const res = await fetch("/api/student/applications", {
          headers: { Authorization: `Bearer ${account.access_token}` },
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const data = await res.json() as { applications: ApplicationRecord[]; summary: Summary };
          setApplications(data.applications);
          setSummary(data.summary);
        }
        setGate("student_only");
        return;
      }

      await loadQueue(account.access_token, meBody.role, {status:initialStatus});
      onRole?.(meBody.role);
      setGate("ready");
      onUserChange?.(true);
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Could not load applications.", tone: "error" });
      setGate("error");
    }
  }, [loadQueue, onUserChange]);

  useEffect(() => {
    if (!auth) {
      setGate("signed_out");
      return;
    }
    let active = true;
    void restoreSignIn().then((account) => {
      if (active) return checkSession(account);
    }).catch(() => {
      if (active) {setGate("signed_out");setFeedback({text:"Sign-in could not be completed. Try again.",tone:"error"});}
    });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (overview || gate !== "ready" || !user || !role) return;
    const t = setTimeout(() => {
      void loadQueue(user.access_token, role, { q: query, status: statusFilter, year: yearFilter }).catch((err) => {
        setFeedback({ text: err instanceof Error ? err.message : "Could not filter applications.", tone: "error" });
      });
    }, 150);
    return () => clearTimeout(t);
  }, [gate, user, role, query, statusFilter, yearFilter, loadQueue]);

  async function signIn() {
    try {
      await auth?.signinRedirect();
    } catch {
      setFeedback({ text: "Identity provider unavailable. Try again.", tone: "error" });
    }
  }

  async function signOut() {
    setUser(null);
    setSelected(null);
    setApplications([]);
    setAudit([]);
    setGate("signed_out");
    onUserChange?.(false);
    await auth?.removeUser();
  }

  async function openApplication(code: string, keepFeedback = false) {
    if (!user) return;
    if (!keepFeedback) {
      setBusy(true);
      setFeedback(null);
    }
    try {
      const res = await fetch(`/api/staff/applications/${encodeURIComponent(code)}`, {
        headers: { Authorization: `Bearer ${user.access_token}` },
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({})) as { application?: ApplicationDetail; error?: string };
      if (!res.ok || !data.application) throw new Error(data.error ?? "Could not load application.");
      setSelected(data.application);
      if (!keepFeedback) setRemark("");
    } catch (err) {
      if (!keepFeedback) {
        setFeedback({ text: err instanceof Error ? err.message : "Could not load application.", tone: "error" });
      }
    } finally {
      if (!keepFeedback) setBusy(false);
    }
  }

  async function runAction(action: StaffAction) {
    if (!user || !role || !selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/staff/applications/${encodeURIComponent(selected.applicationCode)}/transition`, {
        method: "POST",
        headers: { Authorization: `Bearer ${user.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action, remarks: remark }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json().catch(() => ({})) as { application?: ApplicationDetail; error?: string };
      if (!res.ok || !data.application) throw new Error(data.error ?? "Action could not be completed.");
      setSelected(data.application);
      setRemark("");
      await loadQueue(user.access_token, role, { q: query, status: statusFilter, year: yearFilter });
      setFeedback({ text: `${data.application.applicationCode} is now ${STATUS_LABEL[data.application.status]}.`, tone: "success" });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Action failed.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (gate === "error") return <div className="surface">
    <h2>Could not load the workspace</h2>
    <p role="alert">{feedback?.text}</p>
    <div className="action-row"><button className="btn" onClick={()=>checkSession(user)}>Retry</button>
    <button className="btn btn-ghost" onClick={signOut}>Sign out</button></div>
  </div>;
  if (gate === "checking") {
    return <div className="surface"><p className="cell-sub" role="status">Loading applications…</p></div>;
  }
  if (gate === "signed_out") {
    return (
      <div className="desk-login">
        <div className="login-brand">
          <img className="login-logo" src="/logo.png" width="44" height="44" alt="ScholarDesk" />
          <span>ScholarDesk</span>
        </div>
        <span className="login-pill">A.Y. 2026–27 Scholarship Portal</span>
        <h1>Scholarship office</h1>
        <p>K. K. Wagh Polytechnic, Nashik</p>
        <button className="btn" type="button" onClick={signIn} disabled={!auth}>Sign in to ScholarDesk</button>
        {!auth && <p role="alert">Sign-in is unavailable. Check the web sign-in configuration.</p>}
        {feedback && <p role="alert">{feedback.text}</p>}
      </div>
    );
  }
  if (gate === "pending" || gate === "disabled") {
    return (
      <div className="surface" style={{ maxWidth: 480 }}>
        <h2>{gate === "disabled" ? "Account disabled" : "Pending approval"}</h2>
        <p className="cell-sub" style={{ marginTop: 6 }}>
          {gate === "disabled" ? "Your account has been disabled." : "Your account is awaiting administrator role assignment."}
        </p>
        {feedback && <p className={`feedback ${feedback.tone}`} style={{ marginTop: 12 }}>{feedback.text}</p>}
        <div className="action-row">
          <button className="btn" type="button" onClick={() => void checkSession(user)}>Check status again</button>
          <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  if (gate === "student_only") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div>
            <h2>My applications</h2>
            <p className="cell-sub" style={{ marginTop: 4 }}>Your submitted and draft scholarship applications.</p>
          </div>
          <button className="btn btn-ghost btn-sm" style={{ whiteSpace: "nowrap", flexShrink: 0 }} type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
        <div className="surface flush">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Application</th><th>Scheme</th><th>Status</th><th>Latest remark</th></tr></thead>
              <tbody>
                {applications.length === 0 && <tr><td colSpan={4} className="cell-sub">No applications yet. Submit from the ScholarDesk Android app.</td></tr>}
                {applications.map((a) => (
                  <tr key={a.applicationCode}>
                    <td><div className="cell-title">{a.applicationCode}</div><div className="cell-sub">A.Y. {a.academicYear}</div></td>
                    <td>{a.schemeName}</td>
                    <td><span className={`status-text ${statusClass(a.status)}`}>{STATUS_LABEL[a.status]}</span></td>
                    <td className="cell-sub">{a.rejectionReason ?? a.latestRemark ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (overview && user && role) return overview(user.access_token,summary,role);
  if (selected) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setSelected(null); setFeedback(null); }}>
            ← Back to queue
          </button>
          <span className={`status-text ${statusClass(selected.status)}`}>{STATUS_LABEL[selected.status]}</span>
        </div>

        {feedback && <div className={`feedback ${feedback.tone}`} role="status">{feedback.text}</div>}

        <div className="review-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="surface">
              <h2>{selected.schemeName}</h2>
              <p className="cell-sub" style={{ marginTop: 4 }}>{selected.applicationCode} · A.Y. {selected.academicYear}</p>
              <div className="kv-list" style={{ marginTop: 12 }}>
                <div className="kv-row"><span className="kv-key">Student</span><span className="kv-val">{selected.studentName ?? selected.erpStudentId}</span></div>
                <div className="kv-row"><span className="kv-key">Student ID</span><span className="kv-val">{selected.erpStudentId}</span></div>
                <div className="kv-row"><span className="kv-key">Dept / Year</span><span className="kv-val">{selected.yearOfStudy ?? "—"} · {selected.department ?? "—"}</span></div>
                <div className="kv-row"><span className="kv-key">Category snapshot</span><span className="kv-val">{selected.categorySnapshot}</span></div>
                <div className="kv-row"><span className="kv-key">Income snapshot</span><span className="kv-val">{inr(selected.incomeSnapshot)}</span></div>
                {selected.studentNote && <div className="kv-row"><span className="kv-key">Student note</span><span className="kv-val">{selected.studentNote}</span></div>}
                {selected.latestRemark && <div className="kv-row"><span className="kv-key">Latest remark</span><span className="kv-val">{selected.latestRemark}</span></div>}
                {selected.rejectionReason && <div className="kv-row"><span className="kv-key">Rejection reason</span><span className="kv-val" style={{ color: "var(--danger)" }}>{selected.rejectionReason}</span></div>}
              </div>
              {selected.missingDocCodes.length > 0 && (
                <div className="feedback error" style={{ marginTop: 12 }}>
                  Missing/unverified mandatory documents: {selected.missingDocCodes.join(", ")}. Final verification is blocked until complete (APP-03).
                </div>
              )}
            </div>

            {user && (
              <DocumentsPanel
                erpStudentId={selected.erpStudentId}
                token={user.access_token}
                isAdmin={role === "admin"}
                onChanged={() => void openApplication(selected.applicationCode, true)}
              />
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="surface">
              <h3 style={{ marginBottom: 10 }}>Review actions ({role?.toUpperCase()})</h3>
              {selected.allowedActions.length === 0 ? (
                <p className="cell-sub">No actions available for your role while this application is {STATUS_LABEL[selected.status]}.</p>
              ) : (
                <>
                  <label>
                    Remarks / correction request (required for Return or Reject)
                    <textarea
                      value={remark}
                      onChange={(e) => setRemark(e.target.value)}
                      placeholder="Record verification remarks, correction instructions, or rejection reason…"
                    />
                  </label>
                  <div className="action-row">
                    {selected.allowedActions.map((act) => (
                      <button
                        key={act}
                        type="button"
                        disabled={busy}
                        className={ACTION_META[act].className}
                        onClick={() => void runAction(act)}
                      >
                        {ACTION_META[act].label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="surface">
              <h3 style={{ marginBottom: 12 }}>Status history</h3>
              <div className="timeline">
                {selected.history.map((h) => (
                  <div className="timeline-item" key={h.id}>
                    <div className="cell-title" style={{ fontSize: 13 }}>
                      {h.fromStatus ? `${STATUS_LABEL[h.fromStatus]} → ` : ""}{STATUS_LABEL[h.toStatus]}
                    </div>
                    <div className="cell-sub">{h.actorRole} · {h.createdAt.slice(0, 16).replace("T", " ")}</div>
                    {h.remarks && <p style={{ fontSize: 13, marginTop: 4, color: "var(--ink-secondary)" }}>{h.remarks}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="metrics-grid">
        <div className="surface"><div className="metric-value accent">{summary.pending}</div><div className="metric-label">Pending</div></div>
        <div className="surface"><div className="metric-value" style={{ color: "var(--warning)" }}>{summary.underVerification}</div><div className="metric-label">Under Verification</div></div>
        <div className="surface"><div className="metric-value" style={{ color: "var(--success)" }}>{summary.verified}</div><div className="metric-label">Verified</div></div>
        <div className="surface"><div className="metric-value" style={{ color: "var(--success)" }}>{summary.approved}</div><div className="metric-label">Approved</div></div>
        <div className="surface"><div className="metric-value" style={{ color: "var(--warning)" }}>{summary.returnedForCorrection}</div><div className="metric-label">Returned</div></div>
        <div className="surface"><div className="metric-value" style={{ color: "var(--danger)" }}>{summary.rejected}</div><div className="metric-label">Rejected</div></div>
      </div>

      <div className="filter-bar">
        <input type="search" placeholder="Search application ID, student, student ID, or scheme…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All statuses</option>
          {(["pending", "under_verification", "verified", "approved", "returned_for_correction", "rejected"] as AppStatus[]).map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
        <input style={{ flex: "0 1 130px" }} placeholder="2026-27" aria-label="Academic year" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} />
      </div>

      {feedback && <div className={`feedback ${feedback.tone}`} role="status">{feedback.text}</div>}

      <div className="surface flush">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Application</th>
                <th>Student</th>
                <th>Scheme</th>
                <th>Docs</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {applications.length === 0 && (
                <tr><td colSpan={6} className="cell-sub">No applications match your filter.</td></tr>
              )}
              {applications.map((a) => (
                <tr key={a.applicationCode}>
                  <td><div className="cell-title">{a.applicationCode}</div><div className="cell-sub">{a.academicYear}</div></td>
                  <td><div className="cell-title">{a.studentName ?? a.erpStudentId}</div><div className="cell-sub">{a.erpStudentId} · {a.categorySnapshot}</div></td>
                  <td><div className="cell-title">{a.schemeName}</div><div className="cell-sub">{a.schemeCode}</div></td>
                  <td className="cell-sub" style={a.missingDocCodes.length > 0 ? { color: "var(--danger)" } : undefined}>
                    {a.missingDocCodes.length > 0 ? `${a.missingDocCodes.length} missing` : "Complete"}
                  </td>
                  <td><span className={`status-text ${statusClass(a.status)}`}>{STATUS_LABEL[a.status]}</span></td>
                  <td style={{ textAlign: "right" }}>
                    <button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={() => void openApplication(a.applicationCode)}>
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(role === "hod" || role === "admin") && audit.length > 0 && (
        <div className="surface flush">
          <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h3>Application audit log</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Application</th><th>Action</th><th>Actor</th><th>Remarks</th></tr></thead>
              <tbody>
                {audit.slice(0, 15).map((entry) => (
                  <tr key={entry.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{entry.createdAt.slice(0, 16).replace("T", " ")}</td>
                    <td>{entry.applicationCode ?? "—"}</td>
                    <td>{entry.action}</td>
                    <td>{entry.actorRole}</td>
                    <td className="cell-sub">{entry.remarks ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
