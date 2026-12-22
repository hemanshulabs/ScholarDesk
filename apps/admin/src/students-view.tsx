import { CapPanel } from "./cap-panel";
import { useCallback, useEffect, useState } from "react";
import type { User } from "oidc-client-ts";
import { auth, restoreSignIn } from "./auth";
import { DocumentsPanel } from "./documents-panel";
import { AdminRecordEditors, CsvImportPanel, ManualStudentPanel } from "./student-onboarding-panels";

type Role = "student" | "verifier" | "hod" | "admin";
type VerificationStatus = "pending" | "verified" | "flagged";

type StudentSummary = {
  erpStudentId: string;
  fullName: string;
  email: string | null;
  admissionNumber: string;
  admissionYear: number;
  course: string;
  department: string;
  academicYear: string;
  yearOfStudy: "FY" | "SY" | "TY";
  category: string;
  familyIncome: number;
  accountSubject: string | null;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  documentCount: number;
  missingDocumentCount: number;
  source: string;
};

type StudentProfile = StudentSummary & {
  phone: string | null;
  dateOfBirth: string | null;
  gender: string;
  admissionType: string;
  subCategory: string | null;
  incomeSource: string;
  verificationRemarks: string | null;
  verifiedBySubject: string | null;
  erpSyncedAt: string;
  academicRecords: Array<{
    academicYear: string;
    semester: string;
    examName: string;
    percentage: number | null;
    resultStatus: string;
  }>;
  documents: Array<{
    docCode: string;
    title: string;
    docType: string;
    academicYear: string;
    source: string;
    permanent: boolean;
    locked: boolean;
    verificationStatus: "verified" | "pending" | "expired" | "missing";
    certificateNumber: string | null;
    issuedDate: string | null;
    validUntil: string | null;
  }>;
};

type SyncLog = {
  id: string;
  mode: string;
  studentsSynced: number;
  documentsSynced: number;
  summary: string;
  createdAt: string;
};

function statusStyle(status: string): string {
  if (status === "verified") return "status-approved";
  if (status === "flagged" || status === "missing" || status === "expired") return "status-rejected";
  return "status-pending";
}

function statusLabel(status: string): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function StudentsView({ onUserChange,initialFilter="" }: { initialFilter?:string;onUserChange?: (signedIn: boolean) => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [gate, setGate] = useState<"checking" | "signed_out" | "pending" | "disabled" | "student_only" | "ready">("checking");
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [summary, setSummary] = useState({ total: 0, verified: 0, pending: 0, flagged: 0 });
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>([]);
  const [selected, setSelected] = useState<StudentProfile | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [remark, setRemark] = useState("");
  const [linkSubject, setLinkSubject] = useState("");
  const [linkEmail, setLinkEmail] = useState("");
  const [panel, setPanel] = useState<"none" | "csv" | "manual" | "cap">(initialFilter==="profiles"?"none":"cap");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "neutral" | "error" | "success" } | null>(null);

  const loadList = useCallback(async (token: string, opts?: { q?: string; category?: string; status?: string }) => {
    const params = new URLSearchParams();
    if (opts?.q?.trim()) params.set("q", opts.q.trim());
    if (opts?.category) params.set("category", opts.category);
    if (opts?.status) params.set("status", opts.status);
    const qs = params.toString() ? `?${params.toString()}` : "";

    const [listRes, logRes] = await Promise.all([
      fetch(`/api/staff/students${qs}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }),
      fetch("/api/admin/erp/sync-logs", { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }),
    ]);
    if (!listRes.ok || !logRes.ok) throw new Error("Could not load student records.");
    const listData = await listRes.json() as { students: StudentSummary[]; summary: typeof summary };
    const logData = await logRes.json() as { logs: SyncLog[] };
    setStudents(listData.students);
    setSummary(listData.summary);
    setSyncLogs(logData.logs);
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
      const meRes = await fetch("/api/me", { headers: { Authorization: `Bearer ${account.access_token}` }, signal: AbortSignal.timeout(8000) });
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
      if (!meRes.ok || !meBody.role) throw new Error("Could not verify your account.");
      setRole(meBody.role);

      if (meBody.role === "student") {
        onUserChange?.(false);
        const profRes = await fetch("/api/student/profile", {
          headers: { Authorization: `Bearer ${account.access_token}` },
          signal: AbortSignal.timeout(8000),
        });
        if (profRes.ok) {
          const data = await profRes.json() as { profile: StudentProfile };
          setSelected(data.profile);
        } else {
          setSelected(null);
        }
        setGate("student_only");
        return;
      }

      if(meBody.role!=="admin" || initialFilter==="profiles") await loadList(account.access_token);
      setGate("ready");
      onUserChange?.(true);
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Could not load profile data.", tone: "error" });
      setGate("pending");
    }
  }, [loadList, onUserChange]);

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
    if (gate !== "ready" || !user || (panel==="cap"&&role==="admin")) return;
    const t = setTimeout(() => {
      void loadList(user.access_token, { q: query, category: categoryFilter, status: statusFilter }).catch((err) => {
        setFeedback({ text: err instanceof Error ? err.message : "Could not filter records.", tone: "error" });
      });
    }, 150);
    return () => clearTimeout(t);
  }, [gate, user, query, categoryFilter, statusFilter, loadList,panel,role]);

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
    setStudents([]);
    setGate("signed_out");
    onUserChange?.(false);
    await auth?.removeUser();
  }

  async function openDetail(erpStudentId: string) {
    if (!user) return;
    setLoadingDetail(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/staff/students/${encodeURIComponent(erpStudentId)}`, {
        headers: { Authorization: `Bearer ${user.access_token}` },
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({})) as { profile?: StudentProfile; error?: string };
      if (!res.ok || !data.profile) throw new Error(data.error ?? "Could not load student profile.");
      setSelected(data.profile);
      setRemark(data.profile.verificationRemarks ?? "");
      setLinkSubject(data.profile.accountSubject ?? "");
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Failed to load profile.", tone: "error" });
    } finally {
      setLoadingDetail(false);
    }
  }

  async function submitVerification(nextStatus: VerificationStatus) {
    if (!user || !selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/staff/students/${encodeURIComponent(selected.erpStudentId)}/verify`, {
        method: "POST",
        headers: { Authorization: `Bearer ${user.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, remarks: remark }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({})) as { profile?: StudentProfile; error?: string };
      if (!res.ok || !data.profile) throw new Error(data.error ?? "Verification failed.");
      setSelected(data.profile);
      await loadList(user.access_token, { q: query, category: categoryFilter, status: statusFilter });
      setFeedback({ text: `${data.profile.erpStudentId} marked as ${statusLabel(nextStatus)}.`, tone: "success" });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Verification failed.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function saveAccountLink() {
    if (!user || !selected) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/staff/students/${encodeURIComponent(selected.erpStudentId)}/link`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${user.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          accountSubject: linkSubject.trim() || null,
          accountEmail: !linkSubject.trim() && linkEmail.trim() ? linkEmail.trim() : undefined,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({})) as { profile?: StudentProfile; error?: string };
      if (!res.ok || !data.profile) throw new Error(data.error ?? "Could not link account.");
      setSelected(data.profile);
      await loadList(user.access_token, { q: query, category: categoryFilter, status: statusFilter });
      setFeedback({ text: "Account link updated.", tone: "success" });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Could not link account.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (gate === "checking") {
    return <div className="surface"><p className="cell-sub" role="status">Loading student profiles…</p></div>;
  }

  if (gate === "signed_out") {
    return (
      <div className="surface" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h3>Sign in required</h3>
          <p className="cell-sub">Sign in with a student, verifier, HOD, or administrator account to view student records.</p>
        </div>
        {auth && <button className="btn" type="button" onClick={signIn}>Sign in</button>}
      </div>
    );
  }

  if (gate === "pending" || gate === "disabled") {
    return (
      <div className="surface" style={{ maxWidth: 520, display: "flex", flexDirection: "column", gap: 12 }}>
        <h2>{gate === "disabled" ? "Account disabled" : "Pending approval"}</h2>
        <p className="cell-sub">
          {gate === "disabled"
            ? "Your access has been disabled by an administrator."
            : "Your account is awaiting administrator role assignment."}
        </p>
        {feedback && <div className={`feedback ${feedback.tone}`}>{feedback.text}</div>}
        <div className="action-row">
          <button className="btn" type="button" onClick={() => void checkSession(user)}>Check status again</button>
          <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  if (gate === "student_only") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <p className="cell-sub">Read-only view of your linked student record.</p>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => void signOut()}>Sign out</button>
        </div>
        {!selected ? (
          <div className="surface">
            <h3>Student profile pending</h3>
            <p className="cell-sub" style={{ marginTop: 6 }}>
              Ask the scholarship office to link your Application ID to your sign-in email, then complete your profile in the Android app.
            </p>
          </div>
        ) : (
          <ProfileDetails profile={selected} />
        )}
      </div>
    );
  }

  const tabs=role==="admin" && <div className="view-switch">
    <button aria-pressed={panel==="cap"} onClick={()=>setPanel("cap")}>Excel roster</button>
    <button aria-pressed={panel!=="cap"} onClick={()=>setPanel("none")}>Student profiles</button>
  </div>;
  if (!selected && user && role==="admin" && panel==="cap") return <div className="overview">
    {tabs}
    {feedback && <div role="status" className={"feedback "+feedback.tone}>{feedback.text}</div>}
    {loadingDetail && <p role="status">Opening profile…</p>}
    <CapPanel token={user.access_token} onOpen={openDetail} initialFilter={initialFilter==="profiles"?"":initialFilter}/>
  </div>;
  if (selected) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setSelected(null); setFeedback(null); }}>
            ← Back to students
          </button>
          <span className="cell-sub">Source: {selected.source}</span>
        </div>

        {feedback && <div className={`feedback ${feedback.tone}`} role="status">{feedback.text}</div>}

        <ProfileDetails profile={selected} />

        {user && (
          <DocumentsPanel
            erpStudentId={selected.erpStudentId}
            token={user.access_token}
            isAdmin={role === "admin"}
          />
        )}

        {user && role === "admin" && (
          <AdminRecordEditors
            erpStudentId={selected.erpStudentId}
            token={user.access_token}
            defaultAcademicYear={selected.academicYear}
            onUpdated={(msg) => {
              setFeedback({ text: msg, tone: "success" });
              void openDetail(selected.erpStudentId);
            }}
          />
        )}

        <div className="review-grid">
          <div className="surface">
            <h3 style={{ marginBottom: 10 }}>Verify student details</h3>
            <label>
              Verification remarks (required when flagging)
              <textarea value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="Confirm category, admission year, course, and income details…" />
            </label>
            <div className="action-row">
              <button className="btn" type="button" disabled={busy} onClick={() => void submitVerification("verified")}>Mark verified</button>
              <button className="btn btn-danger" type="button" disabled={busy} onClick={() => void submitVerification("flagged")}>Flag mismatch</button>
            </div>
          </div>

          {role === "admin" && (
            <div className="surface">
              <h3 style={{ marginBottom: 10 }}>Link sign-in account</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <label>
                  Link by signed-in email (recommended)
                  <input type="email" value={linkEmail} onChange={(e) => setLinkEmail(e.target.value)} placeholder="student@gmail.com" />
                </label>
                <label>
                  Or account ID (leave both blank to unlink)
                  <input value={linkSubject} onChange={(e) => setLinkSubject(e.target.value)} placeholder="ID from Users & access" />
                </label>
              </div>
              <div className="action-row">
                <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void saveAccountLink()}>Save link</button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {tabs}
      <div className="metrics-grid">
        <div className="surface"><div className="metric-value accent">{summary.total}</div><div className="metric-label">Student profiles</div></div>
        <div className="surface"><div className="metric-value" style={{ color: "var(--success)" }}>{summary.verified}</div><div className="metric-label">Verified</div></div>
        <div className="surface"><div className="metric-value" style={{ color: "var(--warning)" }}>{summary.pending}</div><div className="metric-label">Pending review</div></div>
        <div className="surface"><div className="metric-value" style={{ color: "var(--danger)" }}>{summary.flagged}</div><div className="metric-label">Flagged</div></div>
      </div>

      <div className="filter-bar">
        <input type="search" placeholder="Search name, Application ID, admission no., or email…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} aria-label="Filter by category">
          <option value="">All categories</option>
          {["OPEN", "OBC", "EBC", "EWS", "SEBC", "SC", "ST", "VJNT", "SBC", "MINORITY"].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="verified">Verified</option>
          <option value="flagged">Flagged</option>
        </select>
        {role === "admin" && (
          <>
            <button className="btn btn-sm" type="button" onClick={() => setPanel(panel === "manual" ? "none" : "manual")}>
              Add student
            </button>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setPanel(panel === "csv" ? "none" : "csv")}>
              Import CSV
            </button>

          </>
        )}
      </div>


      {panel === "csv" && user && role === "admin" && (
        <CsvImportPanel
          token={user.access_token}
          onClose={() => setPanel("none")}
          onDone={(msg) => {
            setPanel("none");
            setFeedback({ text: msg, tone: "success" });
            void loadList(user.access_token, { q: query, category: categoryFilter, status: statusFilter });
          }}
        />
      )}

      {panel === "manual" && user && role === "admin" && (
        <ManualStudentPanel
          token={user.access_token}
          onClose={() => setPanel("none")}
          onDone={(msg) => {
            setPanel("none");
            setFeedback({ text: msg, tone: "success" });
            void loadList(user.access_token, { q: query, category: categoryFilter, status: statusFilter });
          }}
        />
      )}

      {feedback && <div className={`feedback ${feedback.tone}`} role="status">{feedback.text}</div>}

      <div className="surface flush">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Admission & Course</th>
                <th>Category / Income</th>
                <th>Documents</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {students.length === 0 && (
                <tr>
                  <td colSpan={6} className="cell-sub">
                    {summary.total === 0
                      ? "Link a candidate in the Excel roster. Their profile appears here once they enter their income in the Android app."
                      : "No students match your current filter."}
                  </td>
                </tr>
              )}
              {students.map((s) => (
                <tr key={s.erpStudentId}>
                  <td>
                    <div className="cell-title">{s.fullName}</div>
                    <div className="cell-sub">{s.erpStudentId}</div>
                  </td>
                  <td>
                    <div>{s.yearOfStudy} · {s.department}</div>
                    <div className="cell-sub">{s.admissionNumber} ({s.admissionYear})</div>
                  </td>
                  <td>
                    <div className="cell-title">{s.category}</div>
                    <div className="cell-sub">₹{s.familyIncome.toLocaleString("en-IN")}</div>
                  </td>
                  <td>
                    <span>{s.documentCount} total</span>
                    {s.missingDocumentCount > 0 && <div className="cell-sub" style={{ color: "var(--danger)" }}>{s.missingDocumentCount} missing</div>}
                  </td>
                  <td><span className={`status-text ${statusStyle(s.verificationStatus)}`}>{statusLabel(s.verificationStatus)}</span></td>
                  <td style={{ textAlign: "right" }}>
                    <button className="btn btn-secondary btn-sm" type="button" disabled={loadingDetail} onClick={() => void openDetail(s.erpStudentId)}>
                      Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {syncLogs.length > 0 && (
        <div className="surface flush">
          <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h3>Student import history</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Mode</th><th>Summary</th></tr></thead>
              <tbody>
                {syncLogs.slice(0, 5).map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: "nowrap" }}>{log.createdAt.slice(0, 16).replace("T", " ")}</td>
                    <td>{log.mode}</td>
                    <td className="cell-sub">{log.summary}</td>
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

function ProfileDetails({ profile }: { profile: StudentProfile }) {
  return (
    <div className="review-grid">
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div className="surface">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
            <div>
              <h2>{profile.fullName}</h2>
              <p className="cell-sub">{profile.erpStudentId} · {profile.course}</p>
            </div>
            <span className={`status-text ${statusStyle(profile.verificationStatus)}`}>{statusLabel(profile.verificationStatus)}</span>
          </div>
          <div className="kv-list">
            <div className="kv-row"><span className="kv-key">Email</span><span className="kv-val">{profile.email ?? "—"}</span></div>
            <div className="kv-row"><span className="kv-key">Phone</span><span className="kv-val">{profile.phone ?? "—"}</span></div>
            <div className="kv-row"><span className="kv-key">Date of birth</span><span className="kv-val">{profile.dateOfBirth ?? "—"}</span></div>
            <div className="kv-row"><span className="kv-key">Admission no.</span><span className="kv-val">{profile.admissionNumber}</span></div>
            <div className="kv-row"><span className="kv-key">Admission year</span><span className="kv-val">{profile.admissionYear} ({profile.admissionType})</span></div>
            <div className="kv-row"><span className="kv-key">Department / Year</span><span className="kv-val">{profile.department} · {profile.yearOfStudy}</span></div>
            <div className="kv-row"><span className="kv-key">Category</span><span className="kv-val">{profile.category}{profile.subCategory ? ` (${profile.subCategory})` : ""}</span></div>
            <div className="kv-row"><span className="kv-key">Family income</span><span className="kv-val">₹{profile.familyIncome.toLocaleString("en-IN")}</span></div>
            {profile.verificationRemarks && (
              <div className="kv-row"><span className="kv-key">Staff remark</span><span className="kv-val" style={{ maxWidth: 260 }}>{profile.verificationRemarks}</span></div>
            )}
          </div>
        </div>

        <div className="surface flush">
          <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h3>Academic records</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Year / Sem</th><th>Exam</th><th>Score</th><th>Result</th></tr></thead>
              <tbody>
                {profile.academicRecords.length === 0 && <tr><td colSpan={4} className="cell-sub">No academic records found.</td></tr>}
                {profile.academicRecords.map((rec) => (
                  <tr key={`${rec.academicYear}-${rec.semester}`}>
                    <td>{rec.academicYear} · {rec.semester}</td>
                    <td>{rec.examName}</td>
                    <td>{rec.percentage !== null ? `${rec.percentage}%` : "—"}</td>
                    <td>{rec.resultStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="surface">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h3>College documents</h3>
          <span className="cell-sub">Read-only metadata</span>
        </div>
        {profile.documents.length === 0 && <p className="cell-sub">No college documents on file.</p>}
        {profile.documents.map((doc) => (
          <div className="doc-row" key={`${doc.docCode}-${doc.academicYear}`}>
            <div>
              <div className="cell-title" style={{ fontSize: 14 }}>{doc.title}</div>
              <div className="cell-sub">
                {doc.certificateNumber ? `${doc.certificateNumber} · ` : ""}
                {doc.validUntil ? `Valid till ${doc.validUntil} · ` : ""}
                {doc.locked ? "Locked · Permanent" : doc.academicYear}
              </div>
            </div>
            <span className={`status-text ${statusStyle(doc.verificationStatus)}`} style={{ fontSize: 12 }}>
              {statusLabel(doc.verificationStatus)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
