import { useCallback, useEffect, useState } from "react";
import type { User } from "oidc-client-ts";
import { auth, restoreSignIn } from "./auth";

type Role = "student" | "verifier" | "hod" | "admin";

type ReportResult = {
  type: string;
  title: string;
  srsId: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string | number | null>>;
  total: number;
  page: number;
  pageSize: number;
  summary: {
    students: number;
    applications: number;
    pending: number;
    underVerification: number;
    verified: number;
    approved: number;
    returnedForCorrection: number;
    rejected: number;
    missingDocuments: number;
    expiredDocuments: number;
    byCategory: Array<{ category: string; students: number; applications: number; approved: number }>;
    byYear: Array<{ academicYear: string; total: number; verified: number; approved: number; rejected: number }>;
  };
};

type UnifiedAuditEntry = {
  id: string;
  source: "application" | "document" | "account" | "erp";
  recordRef: string | null;
  actorSubject: string;
  actorRole: string;
  action: string;
  previousState: string | null;
  nextState: string | null;
  remarks: string | null;
  createdAt: string;
};

const REPORT_OPTIONS: Array<{ type: string; label: string; hodOrAdmin?: boolean }> = [
  { type: "student_wise", label: "REP-01 · Student-wise Scholarship Report" },
  { type: "category_wise", label: "REP-02 · Category-wise Scholarship Report" },
  { type: "scheme_eligibility", label: "REP-03 · Scheme-wise Eligibility Report" },
  { type: "pending_documents", label: "REP-04 · Pending Document Report" },
  { type: "verified_applications", label: "REP-05 · Verified Application Report" },
  { type: "approved_applications", label: "REP-06 · Approved Application Report" },
  { type: "rejected_applications", label: "REP-07 · Rejected Application Report" },
  { type: "missing_documents", label: "REP-08 · Missing Document Report" },
  { type: "income_certificates", label: "REP-09 · Income Certificate Report" },
  { type: "academic_year_history", label: "REP-10 · Academic Year-wise History" },
  { type: "staff_verification", label: "REP-11 · Staff Verification Report" },
  { type: "audit", label: "REP-12 · Audit Report", hodOrAdmin: true },
  { type: "application_status", label: "REP-13 · Application Status Report" },
  { type: "document_checklist", label: "REP-14 · Document Checklist Report" },
];

export function LiveReportsView({ onUserChange }: { onUserChange?: (signedIn: boolean) => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [gate, setGate] = useState<"checking" | "signed_out" | "pending" | "disabled" | "denied" | "ready">("checking");
  const [subTab, setSubTab] = useState<"reports" | "audit">("reports");

  const [reportType, setReportType] = useState("student_wise");
  const [academicYear, setAcademicYear] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [report, setReport] = useState<ReportResult | null>(null);

  const [auditSource, setAuditSource] = useState("");
  const [auditQ, setAuditQ] = useState("");
  const [auditPage, setAuditPage] = useState(1);
  const [auditEntries, setAuditEntries] = useState<UnifiedAuditEntry[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);

  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "neutral" | "error" | "success" } | null>(null);

  const loadReport = useCallback(async (token: string) => {
    const params = new URLSearchParams({ type: reportType, page: String(page), pageSize: "25" });
    if (academicYear.trim()) params.set("academicYear", academicYear.trim());
    if (category) params.set("category", category);
    if (status) params.set("status", status);
    if (q.trim()) params.set("q", q.trim());

    const res = await fetch(`/api/staff/reports?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error("Could not load report.");
    setReport(await res.json() as ReportResult);
  }, [reportType, academicYear, category, status, q, page]);

  const loadAudit = useCallback(async (token: string) => {
    const params = new URLSearchParams({ page: String(auditPage), pageSize: "25" });
    if (auditSource) params.set("source", auditSource);
    if (auditQ.trim()) params.set("q", auditQ.trim());

    const res = await fetch(`/api/admin/audit/unified?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error("Could not load audit trail.");
    const data = await res.json() as { entries: UnifiedAuditEntry[]; total: number };
    setAuditEntries(data.entries);
    setAuditTotal(data.total);
  }, [auditSource, auditQ, auditPage]);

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
        setGate("denied");
        onUserChange?.(false);
        return;
      }
      await loadReport(account.access_token);
      setGate("ready");
      onUserChange?.(true);
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Could not load reports.", tone: "error" });
      setGate("pending");
    }
  }, [loadReport, onUserChange]);

  useEffect(() => {
    if (!auth) {
      setGate("signed_out");
      return;
    }
    let active = true;
    void restoreSignIn().then((account) => {
      if (active) return checkSession(account);
    }).catch(() => {
      if (active) setGate("signed_out");
    });
    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (gate !== "ready" || !user) return;
    if (subTab === "reports") {
      void loadReport(user.access_token).catch((err) => {
        setFeedback({ text: err instanceof Error ? err.message : "Could not load report.", tone: "error" });
      });
    } else if (role === "hod" || role === "admin") {
      void loadAudit(user.access_token).catch((err) => {
        setFeedback({ text: err instanceof Error ? err.message : "Could not load audit trail.", tone: "error" });
      });
    }
  }, [gate, user, role, subTab, loadReport, loadAudit]);

  async function exportCsv() {
    if (!user) return;
    setExporting(true);
    setFeedback(null);
    try {
      const params = new URLSearchParams({ type: reportType });
      if (academicYear.trim()) params.set("academicYear", academicYear.trim());
      if (category) params.set("category", category);
      if (status) params.set("status", status);
      if (q.trim()) params.set("q", q.trim());

      const res = await fetch(`/api/staff/reports/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${user.access_token}` },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error("Could not export report CSV.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `scholardesk-${reportType}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback({ text: `Exported ${reportType}.csv.`, tone: "success" });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Export failed.", tone: "error" });
    } finally {
      setExporting(false);
    }
  }

  async function signOut() {
    setUser(null);
    setReport(null);
    setAuditEntries([]);
    setGate("signed_out");
    onUserChange?.(false);
    await auth?.removeUser();
  }

  if (gate === "checking") {
    return <div className="surface"><p className="cell-sub" role="status">Loading reports…</p></div>;
  }
  if (gate === "signed_out") {
    return (
      <div className="surface" style={{ maxWidth: 460 }}>
        <h2>Sign in required</h2>
        <p className="cell-sub" style={{ marginTop: 6 }}>Sign in with a verifier, HOD, or administrator account to access reports and audit logs.</p>
        <div className="action-row"><button className="btn" type="button" onClick={() => void auth?.signinRedirect()} disabled={!auth}>Sign in</button></div>
      </div>
    );
  }
  if (gate === "pending" || gate === "disabled" || gate === "denied") {
    return (
      <div className="surface" style={{ maxWidth: 480 }}>
        <h2>{gate === "disabled" ? "Account disabled" : gate === "denied" ? "Access denied" : "Pending approval"}</h2>
        <p className="cell-sub" style={{ marginTop: 6 }}>
          {gate === "denied"
            ? "Reports and audit logs are restricted to scholarship staff, HOD, and administrators."
            : gate === "disabled"
            ? "Your account has been disabled."
            : "Your account is awaiting administrator role assignment."}
        </p>
        <div className="action-row">
          <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  const canAudit = role === "hod" || role === "admin";
  const maxCategoryApps = Math.max(1, ...(report?.summary.byCategory.map((c) => Math.max(c.students, c.applications)) ?? [1]));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex",flexWrap:"wrap", gap: 8 }}>
          <button type="button" className={`btn btn-sm ${subTab === "reports" ? "" : "btn-ghost"}`} onClick={() => setSubTab("reports")}>
            Reports & analytics
          </button>
          {canAudit && (
            <button type="button" className={`btn btn-sm ${subTab === "audit" ? "" : "btn-ghost"}`} onClick={() => setSubTab("audit")}>
              Unified audit history
            </button>
          )}
        </div>
      </div>

      {feedback && <div className={`feedback ${feedback.tone}`} role="status">{feedback.text}</div>}

      {subTab === "reports" && report && (
        <>
          <div className="metrics-grid">
            <div className="surface"><div className="metric-value">{report.summary.students}</div><div className="metric-label">Students</div></div>
            <div className="surface"><div className="metric-value accent">{report.summary.applications}</div><div className="metric-label">Applications</div></div>
            <div className="surface"><div className="metric-value" style={{ color: "var(--warning)" }}>{report.summary.pending + report.summary.underVerification}</div><div className="metric-label">Pending / Reviewing</div></div>
            <div className="surface"><div className="metric-value" style={{ color: "var(--success)" }}>{report.summary.approved}</div><div className="metric-label">Approved</div></div>
            <div className="surface"><div className="metric-value" style={{ color: "var(--danger)" }}>{report.summary.missingDocuments + report.summary.expiredDocuments}</div><div className="metric-label">Missing / Expired docs</div></div>
          </div>

          <div className="review-grid">
            <div className="surface">
              <h3 style={{ marginBottom: 12 }}>Category-wise distribution</h3>
              {report.summary.byCategory.length === 0 ? (
                <p className="cell-sub">No student records yet.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {report.summary.byCategory.map((c) => (
                    <div key={c.category}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                        <strong>{c.category}</strong>
                        <span className="cell-sub">{c.students} students · {c.applications} apps · {c.approved} approved</span>
                      </div>
                      <div style={{ height: 6, background: "var(--subtle)", borderRadius: 999, overflow: "hidden" }}>
                        <div style={{ height: "100%", width: `${Math.round((Math.max(c.students, c.applications) / maxCategoryApps) * 100)}%`, background: "var(--primary)", borderRadius: 999 }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="surface flush">
              <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h3>Academic-year comparison</h3></div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Year</th><th>Total</th><th>Verified</th><th>Approved</th><th>Rejected</th></tr></thead>
                  <tbody>
                    {report.summary.byYear.length === 0 && <tr><td colSpan={5} className="cell-sub">No submitted applications yet.</td></tr>}
                    {report.summary.byYear.map((y) => (
                      <tr key={y.academicYear}>
                        <td><strong>{y.academicYear}</strong></td>
                        <td>{y.total}</td>
                        <td>{y.verified}</td>
                        <td style={{ color: "var(--success)" }}>{y.approved}</td>
                        <td style={{ color: "var(--danger)" }}>{y.rejected}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="filter-bar">
            <select aria-label="Report type" value={reportType} onChange={(e) => { setReportType(e.target.value); setPage(1); }} style={{ flex: "1 1 280px" }}>
              {REPORT_OPTIONS.filter((opt) => !opt.hodOrAdmin || canAudit).map((opt) => (
                <option key={opt.type} value={opt.type}>{opt.label.replace(/^REP-\d+ · /,"")}</option>
              ))}
            </select>
            <input type="search" placeholder="Search rows…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
            <input style={{ flex: "0 1 120px" }} placeholder="2026-27" aria-label="Academic year" value={academicYear} onChange={(e) => { setAcademicYear(e.target.value); setPage(1); }} />
            <select style={{ flex: "0 1 140px" }} aria-label="Category filter" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
              <option value="">All categories</option>
              {["OPEN", "OBC", "SC", "ST", "VJNT", "SBC", "EBC", "EWS", "SEBC", "MINORITY"].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {reportType === "application_status" && (
              <select style={{ flex: "0 1 160px" }} aria-label="Status filter" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
                <option value="">All statuses</option>
                {["pending", "under_verification", "verified", "approved", "returned_for_correction", "rejected"].map((s) => (
                  <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
                ))}
              </select>
            )}
            <button type="button" className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => void exportCsv()}>
              {exporting ? "Exporting…" : "Export CSV"}
            </button>
          </div>

          <div className="surface flush">
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3>{report.srsId} · {report.title}</h3>
              <span className="cell-sub">{report.total} row(s)</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>{report.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr>
                </thead>
                <tbody>
                  {report.rows.length === 0 && (
                    <tr><td colSpan={report.columns.length} className="cell-sub">No records match the current report filters.</td></tr>
                  )}
                  {report.rows.map((row, idx) => (
                    <tr key={idx}>
                      {report.columns.map((c) => <td key={c.key}>{row[c.key] === null || row[c.key] === undefined ? "—" : String(row[c.key])}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {report.total > report.pageSize && (
              <div style={{ padding: "12px 18px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="cell-sub">Page {report.page} of {Math.ceil(report.total / report.pageSize)}</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={page * report.pageSize >= report.total} onClick={() => setPage((p) => p + 1)}>Next</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {subTab === "audit" && canAudit && (
        <>
          <div className="filter-bar">
            <select aria-label="Audit source" value={auditSource} onChange={(e) => { setAuditSource(e.target.value); setAuditPage(1); }}>
              <option value="">All sources</option>
              <option value="application">Applications</option>
              <option value="document">Documents</option>
              <option value="account">Accounts & roles</option>
              <option value="erp">Student imports</option>
            </select>
            <input type="search" placeholder="Search action, record, actor, or remark…" value={auditQ} onChange={(e) => { setAuditQ(e.target.value); setAuditPage(1); }} />
          </div>

          <div className="surface flush">
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between" }}>
              <h3>Unified audit history</h3>
              <span className="cell-sub">{auditTotal} event(s)</span>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Time</th><th>Source</th><th>Record</th><th>Role</th><th>Action</th><th>Change</th><th>Remarks</th></tr></thead>
                <tbody>
                  {auditEntries.length === 0 && <tr><td colSpan={7} className="cell-sub">No audit events recorded yet.</td></tr>}
                  {auditEntries.map((e) => (
                    <tr key={e.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{e.createdAt.slice(0, 16).replace("T", " ")}</td>
                      <td>{e.source}</td>
                      <td>{e.recordRef ?? "—"}</td>
                      <td>{e.actorRole}</td>
                      <td><strong>{e.action}</strong></td>
                      <td className="cell-sub">{e.previousState ? `${e.previousState} → ${e.nextState ?? ""}` : e.nextState ?? "—"}</td>
                      <td className="cell-sub">{e.remarks ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {auditTotal > 25 && (
              <div style={{ padding: "12px 18px", borderTop: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="cell-sub">Page {auditPage} of {Math.ceil(auditTotal / 25)}</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={auditPage <= 1} onClick={() => setAuditPage((p) => p - 1)}>Previous</button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={auditPage * 25 >= auditTotal} onClick={() => setAuditPage((p) => p + 1)}>Next</button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
