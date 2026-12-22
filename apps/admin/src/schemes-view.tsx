import { useCallback, useEffect, useState } from "react";
import type { User } from "oidc-client-ts";
import { auth, restoreSignIn } from "./auth";

type Role = "student" | "verifier" | "hod" | "admin";
type Outcome = "eligible" | "conditional" | "not_eligible";

type SchemeConfig = {
  schemeCode: string;
  academicYear: string;
  name: string;
  department: string;
  categories: string[];
  incomeLimit: number;
  incomeComparison: "lte" | "gt";
  minAdmissionYear: number | null;
  maxAdmissionYear: number | null;
  requiresNcl: boolean;
  requiredDocCodes: string[];
  tuitionFeeGirls: number;
  tuitionFeeBoys: number;
  examFeeGirls: number;
  examFeeBoys: number;
  developmentFee: number;
  maintenanceAllowance: number;
  maintenanceIsUpTo: boolean;
  notes: string | null;
  referenceOnly: boolean;
  active: boolean;
  updatedAt: string | null;
};

type StudentEvaluationReport = {
  erpStudentId: string;
  fullName: string;
  academicYear: string;
  category: string;
  gender: string;
  familyIncome: number;
  admissionYear: number;
  summary: { total: number; eligible: number; conditional: number; notEligible: number };
  schemes: Array<{
    schemeCode: string;
    name: string;
    department: string;
    outcome: Outcome;
    tuitionFeePercent: number;
    examFeePercent: number;
    developmentFeePercent: number;
    maintenanceAllowance: number;
    maintenanceIsUpTo: boolean;
    referenceOnly: boolean;
    reasons: string[];
  }>;
};

type SchemeDraft = {
  schemeCode: string;
  academicYear: string;
  name: string;
  department: string;
  categories: string[];
  incomeLimit: string;
  incomeComparison: "lte" | "gt";
  minAdmissionYear: string;
  maxAdmissionYear: string;
  requiresNcl: boolean;
  requiredDocCodes: string;
  tuitionFeeGirls: string;
  tuitionFeeBoys: string;
  examFeeGirls: string;
  examFeeBoys: string;
  developmentFee: string;
  maintenanceAllowance: string;
  maintenanceIsUpTo: boolean;
  notes: string;
  referenceOnly: boolean;
  active: boolean;
};

const ALL_CATEGORIES = ["OPEN", "OBC", "SC", "ST", "VJNT", "SBC", "EBC", "EWS", "SEBC", "MINORITY"];

function emptyDraft(academicYear: string): SchemeDraft {
  return {
    schemeCode: "",
    academicYear: academicYear || "2026-27",
    name: "",
    department: "",
    categories: ["OBC"],
    incomeLimit: "250000",
    incomeComparison: "lte",
    minAdmissionYear: "",
    maxAdmissionYear: "",
    requiresNcl: false,
    requiredDocCodes: "INCOME_CERT_2026, FEE_RECEIPT_2026",
    tuitionFeeGirls: "100",
    tuitionFeeBoys: "50",
    examFeeGirls: "100",
    examFeeBoys: "50",
    developmentFee: "0",
    maintenanceAllowance: "0",
    maintenanceIsUpTo: false,
    notes: "",
    referenceOnly: true,
    active: true,
  };
}

function toDraft(scheme: SchemeConfig): SchemeDraft {
  return {
    schemeCode: scheme.schemeCode,
    academicYear: scheme.academicYear,
    name: scheme.name,
    department: scheme.department,
    categories: scheme.categories,
    incomeLimit: String(scheme.incomeLimit),
    incomeComparison: scheme.incomeComparison,
    minAdmissionYear: scheme.minAdmissionYear === null ? "" : String(scheme.minAdmissionYear),
    maxAdmissionYear: scheme.maxAdmissionYear === null ? "" : String(scheme.maxAdmissionYear),
    requiresNcl: scheme.requiresNcl,
    requiredDocCodes: scheme.requiredDocCodes.join(", "),
    tuitionFeeGirls: String(scheme.tuitionFeeGirls),
    tuitionFeeBoys: String(scheme.tuitionFeeBoys),
    examFeeGirls: String(scheme.examFeeGirls),
    examFeeBoys: String(scheme.examFeeBoys),
    developmentFee: String(scheme.developmentFee),
    maintenanceAllowance: String(scheme.maintenanceAllowance),
    maintenanceIsUpTo: scheme.maintenanceIsUpTo,
    notes: scheme.notes ?? "",
    referenceOnly: scheme.referenceOnly,
    active: scheme.active,
  };
}

function inr(value: number): string {
  return `₹${value.toLocaleString("en-IN")}`;
}

function outcomeClass(outcome: Outcome): string {
  if (outcome === "eligible") return "status-approved";
  if (outcome === "conditional") return "status-pending";
  return "status-rejected";
}

function outcomeLabel(outcome: Outcome): string {
  if (outcome === "eligible") return "Eligible";
  if (outcome === "conditional") return "Action needed";
  return "Not eligible";
}

export function SchemesView({ onUserChange }: { onUserChange?: (signedIn: boolean) => void }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null);
  const [gate, setGate] = useState<"checking" | "signed_out" | "pending" | "disabled" | "student_only" | "ready">("checking");
  const [academicYears, setAcademicYears] = useState<string[]>(["2026-27"]);
  const [yearFilter, setYearFilter] = useState("2026-27");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [schemes, setSchemes] = useState<SchemeConfig[]>([]);
  const [studentReport, setStudentReport] = useState<StudentEvaluationReport | null>(null);
  const [editing, setEditing] = useState<SchemeDraft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "neutral" | "error" | "success" } | null>(null);

  const loadSchemes = useCallback(async (token: string, selectedYear?: string) => {
    const qs = selectedYear && selectedYear !== "all" ? `?academicYear=${encodeURIComponent(selectedYear)}` : "";
    const res = await fetch(`/api/admin/schemes${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("Could not load scholarship schemes.");
    const data = await res.json() as { academicYears: string[]; schemes: SchemeConfig[] };
    const years = data.academicYears.length > 0 ? data.academicYears : ["2026-27"];
    setAcademicYears(years);
    setSchemes(data.schemes);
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
      if (!meRes.ok || !meBody.role) throw new Error("Could not verify your account.");
      setRole(meBody.role);

      if (meBody.role === "student") {
        onUserChange?.(false);
        const evalRes = await fetch("/api/student/eligibility", {
          headers: { Authorization: `Bearer ${account.access_token}` },
          signal: AbortSignal.timeout(8000),
        });
        if (evalRes.ok) {
          setStudentReport(await evalRes.json() as StudentEvaluationReport);
        } else {
          setStudentReport(null);
        }
        setGate("student_only");
        return;
      }

      await loadSchemes(account.access_token, yearFilter);
      setGate("ready");
      onUserChange?.(meBody.role === "admin");
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Could not load scheme data.", tone: "error" });
      setGate("pending");
    }
  }, [loadSchemes, onUserChange, yearFilter]);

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
    void loadSchemes(user.access_token, yearFilter).catch((err) => {
      setFeedback({ text: err instanceof Error ? err.message : "Could not reload schemes.", tone: "error" });
    });
  }, [gate, user, yearFilter, loadSchemes]);

  async function signIn() {
    try {
      await auth?.signinRedirect();
    } catch {
      setFeedback({ text: "Identity provider unavailable. Try again.", tone: "error" });
    }
  }

  async function signOut() {
    setUser(null);
    setSchemes([]);
    setStudentReport(null);
    setEditing(null);
    setGate("signed_out");
    onUserChange?.(false);
    await auth?.removeUser();
  }

  async function saveScheme(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !editing) return;
    const code = editing.schemeCode.trim().toUpperCase();
    const year = editing.academicYear.trim();
    if (!/^[A-Z0-9-]+$/.test(code)) {
      setFeedback({ text: "Scheme code may only contain uppercase letters, digits, and hyphens.", tone: "error" });
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(year)) {
      setFeedback({ text: "Academic year must match YYYY-YY (for example, 2026-27).", tone: "error" });
      return;
    }
    if (editing.categories.length === 0) {
      setFeedback({ text: "Select at least one eligible category.", tone: "error" });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const payload = {
        name: editing.name.trim(),
        department: editing.department.trim(),
        categories: editing.categories,
        incomeLimit: Number(editing.incomeLimit),
        incomeComparison: editing.incomeComparison,
        minAdmissionYear: editing.minAdmissionYear.trim() ? Number(editing.minAdmissionYear) : null,
        maxAdmissionYear: editing.maxAdmissionYear.trim() ? Number(editing.maxAdmissionYear) : null,
        requiresNcl: editing.requiresNcl,
        requiredDocCodes: editing.requiredDocCodes.split(",").map((d) => d.trim().toUpperCase()).filter(Boolean),
        tuitionFeeGirls: Number(editing.tuitionFeeGirls) || 0,
        tuitionFeeBoys: Number(editing.tuitionFeeBoys) || 0,
        examFeeGirls: Number(editing.examFeeGirls) || 0,
        examFeeBoys: Number(editing.examFeeBoys) || 0,
        developmentFee: Number(editing.developmentFee) || 0,
        maintenanceAllowance: Number(editing.maintenanceAllowance) || 0,
        maintenanceIsUpTo: editing.maintenanceIsUpTo,
        notes: editing.notes.trim() || null,
        referenceOnly: editing.referenceOnly,
        active: editing.active,
      };
      const res = await fetch(`/api/admin/schemes/${encodeURIComponent(year)}/${encodeURIComponent(code)}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${user.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000),
      });
      const data = await res.json().catch(() => ({})) as { scheme?: SchemeConfig; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not save scheme.");
      setEditing(null);
      setYearFilter(year);
      await loadSchemes(user.access_token, year);
      setFeedback({ text: `Saved ${code} for A.Y. ${year}.`, tone: "success" });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Could not save scheme.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function toggleStatus(scheme: SchemeConfig) {
    if (!user) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/schemes/${encodeURIComponent(scheme.academicYear)}/${encodeURIComponent(scheme.schemeCode)}/status`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${user.access_token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ active: !scheme.active }),
          signal: AbortSignal.timeout(8000),
        },
      );
      const data = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not update scheme status.");
      await loadSchemes(user.access_token, yearFilter);
      setFeedback({
        text: `${scheme.schemeCode} (${scheme.academicYear}) ${scheme.active ? "deactivated" : "activated"}.`,
        tone: "success",
      });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : "Could not update status.", tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  function toggleCategory(cat: string) {
    setEditing((prev) => {
      if (!prev) return prev;
      const exists = prev.categories.includes(cat);
      return {
        ...prev,
        categories: exists ? prev.categories.filter((c) => c !== cat) : [...prev.categories, cat],
      };
    });
  }

  if (gate === "checking") {
    return <div className="surface"><p role="status" className="cell-sub">Checking access…</p></div>;
  }

  if (gate === "signed_out") {
    return (
      <div className="surface" style={{ maxWidth: 460 }}>
        <h2>Sign in required</h2>
        <p className="cell-sub" style={{ marginTop: 6 }}>
          Sign in with your ScholarDesk account to manage scholarship schemes and eligibility rules.
        </p>
        {feedback && <p className={`feedback ${feedback.tone}`} style={{ marginTop: 12 }}>{feedback.text}</p>}
        <div className="action-row">
          <button type="button" className="btn" onClick={() => void signIn()} disabled={!auth}>Sign in</button>
        </div>
      </div>
    );
  }

  if (gate === "pending" || gate === "disabled") {
    return (
      <div className="surface" style={{ maxWidth: 480 }}>
        <h2>{gate === "disabled" ? "Account disabled" : "Pending approval"}</h2>
        <p className="cell-sub" style={{ marginTop: 6 }}>
          {gate === "disabled"
            ? "Your ScholarDesk account has been disabled by an administrator."
            : "Your account is signed in, but an administrator has not assigned a role yet."}
        </p>
        {feedback && <p className={`feedback ${feedback.tone}`} style={{ marginTop: 12 }}>{feedback.text}</p>}
        <div className="action-row">
          <button type="button" className="btn" onClick={() => void checkSession(user)}>Check status again</button>
          <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>Sign out</button>
        </div>
      </div>
    );
  }

  if (gate === "student_only") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div className="surface" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2>Your eligibility · A.Y. {studentReport?.academicYear ?? "2026-27"}</h2>
            <p className="cell-sub">
              {studentReport
                ? `${studentReport.fullName} · ${studentReport.category} · ${inr(studentReport.familyIncome)}`
                : "Your account is not linked to a student profile yet."}
            </p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void signOut()}>Sign out</button>
        </div>
        {studentReport && (
          <div className="surface flush">
            <div className="table-wrap">
              <table>
                <thead><tr><th>Scheme</th><th>Status</th><th>Benefits</th><th>Details</th></tr></thead>
                <tbody>
                  {studentReport.schemes.map((s) => (
                    <tr key={s.schemeCode}>
                      <td>
                        <div className="cell-title">{s.name}</div>
                        <div className="cell-sub">{s.schemeCode} · {s.department}</div>
                      </td>
                      <td><span className={`status-text ${outcomeClass(s.outcome)}`}>{outcomeLabel(s.outcome)}</span></td>
                      <td className="cell-sub">
                        {s.tuitionFeePercent > 0 ? `${s.tuitionFeePercent}% tuition` : "—"}
                        {s.maintenanceAllowance > 0 ? ` · ${s.maintenanceIsUpTo ? "up to " : ""}${inr(s.maintenanceAllowance)}` : ""}
                      </td>
                      <td className="cell-sub">{s.reasons.join(" ") || "All criteria met."}</td>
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

  const canEdit = role === "admin";
  const visible = schemes.filter((s) => {
    if (statusFilter === "active") return s.active;
    if (statusFilter === "inactive") return !s.active;
    return true;
  });
  const activeCount = schemes.filter((s) => s.active).length;
  const referenceCount = schemes.filter((s) => s.referenceOnly).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="metrics-grid">
        <div className="surface">
          <div className="metric-value">{schemes.length}</div>
          <div className="metric-label">Schemes in view</div>
        </div>
        <div className="surface">
          <div className="metric-value accent">{activeCount}</div>
          <div className="metric-label">Active</div>
        </div>
        <div className="surface">
          <div className="metric-value">{referenceCount}</div>
          <div className="metric-label">Provisional rules</div>
        </div>
        <div className="surface">
          <div className="metric-value">{academicYears.length}</div>
          <div className="metric-label">Configured years</div>
        </div>
      </div>

      {feedback && <p className={`feedback ${feedback.tone}`}>{feedback.text}</p>}

      <div className="filter-bar">
        <select aria-label="Academic year" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
          <option value="all">All academic years</option>
          {academicYears.map((y) => <option key={y} value={y}>A.Y. {y}</option>)}
        </select>
        <select aria-label="Status filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}>
          <option value="all">All statuses</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          {canEdit && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setIsNew(true);
                setEditing(emptyDraft(yearFilter === "all" ? "2026-27" : yearFilter));
                setFeedback(null);
              }}
            >
              Add scheme
            </button>
          )}
        </div>
      </div>

      {editing && canEdit && (
        <form className="surface" onSubmit={(e) => void saveScheme(e)} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <h3>{isNew ? "Create scheme configuration" : `Edit ${editing.schemeCode} · A.Y. ${editing.academicYear}`}</h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
          </div>
          <p className="cell-sub">
            Changes apply only to the specified academic year. Use a new academic year (e.g. 2027-28) to preserve historical records.
          </p>

          <div className="year-form">
            <label>
              Scheme code
              <input
                value={editing.schemeCode}
                disabled={!isNew}
                placeholder="SCH-15"
                required
                onChange={(e) => setEditing({ ...editing, schemeCode: e.target.value.toUpperCase() })}
              />
            </label>
            <label>
              Academic year
              <input
                value={editing.academicYear}
                disabled={!isNew}
                placeholder="2026-27"
                required
                onChange={(e) => setEditing({ ...editing, academicYear: e.target.value })}
              />
            </label>
            <label style={{ gridColumn: "span 2" }}>
              Scheme name
              <input
                value={editing.name}
                required
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              />
            </label>
            <label style={{ gridColumn: "span 2" }}>
              Department
              <input
                value={editing.department}
                required
                onChange={(e) => setEditing({ ...editing, department: e.target.value })}
              />
            </label>
          </div>

          <div>
            <div className="section-label">Eligible categories</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {ALL_CATEGORIES.map((cat) => {
                const checked = editing.categories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    className={`btn btn-sm ${checked ? "" : "btn-ghost"}`}
                    onClick={() => toggleCategory(cat)}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="year-form">
            <label>
              Income limit (₹)
              <input
                type="number"
                min={0}
                required
                value={editing.incomeLimit}
                onChange={(e) => setEditing({ ...editing, incomeLimit: e.target.value })}
              />
            </label>
            <label>
              Income condition
              <select
                value={editing.incomeComparison}
                onChange={(e) => setEditing({ ...editing, incomeComparison: e.target.value as "lte" | "gt" })}
              >
                <option value="lte">Up to limit (≤)</option>
                <option value="gt">Above limit (&gt;)</option>
              </select>
            </label>
            <label>
              Min admission year
              <input
                type="number"
                placeholder="Optional"
                value={editing.minAdmissionYear}
                onChange={(e) => setEditing({ ...editing, minAdmissionYear: e.target.value })}
              />
            </label>
            <label>
              Max admission year
              <input
                type="number"
                placeholder="Optional"
                value={editing.maxAdmissionYear}
                onChange={(e) => setEditing({ ...editing, maxAdmissionYear: e.target.value })}
              />
            </label>
          </div>

          <div className="year-form">
            <label>Tuition fee girls (%)<input type="number" min={0} max={100} value={editing.tuitionFeeGirls} onChange={(e) => setEditing({ ...editing, tuitionFeeGirls: e.target.value })} /></label>
            <label>Tuition fee boys (%)<input type="number" min={0} max={100} value={editing.tuitionFeeBoys} onChange={(e) => setEditing({ ...editing, tuitionFeeBoys: e.target.value })} /></label>
            <label>Exam fee girls (%)<input type="number" min={0} max={100} value={editing.examFeeGirls} onChange={(e) => setEditing({ ...editing, examFeeGirls: e.target.value })} /></label>
            <label>Exam fee boys (%)<input type="number" min={0} max={100} value={editing.examFeeBoys} onChange={(e) => setEditing({ ...editing, examFeeBoys: e.target.value })} /></label>
            <label>Development fee (%)<input type="number" min={0} max={100} value={editing.developmentFee} onChange={(e) => setEditing({ ...editing, developmentFee: e.target.value })} /></label>
            <label>Maintenance (₹)<input type="number" min={0} value={editing.maintenanceAllowance} onChange={(e) => setEditing({ ...editing, maintenanceAllowance: e.target.value })} /></label>
          </div>

          <label>
            Required document codes (comma-separated)
            <input
              value={editing.requiredDocCodes}
              onChange={(e) => setEditing({ ...editing, requiredDocCodes: e.target.value })}
            />
          </label>
          <label>
            Notes / conditions
            <textarea
              value={editing.notes}
              onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
            />
          </label>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input type="checkbox" style={{ width: "auto" }} checked={editing.requiresNcl} onChange={(e) => setEditing({ ...editing, requiresNcl: e.target.checked })} />
              Requires NCL certificate
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input type="checkbox" style={{ width: "auto" }} checked={editing.maintenanceIsUpTo} onChange={(e) => setEditing({ ...editing, maintenanceIsUpTo: e.target.checked })} />
              Maintenance is “up to” amount
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input type="checkbox" style={{ width: "auto" }} checked={editing.referenceOnly} onChange={(e) => setEditing({ ...editing, referenceOnly: e.target.checked })} />
              Awaiting college confirmation
            </label>
            <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <input type="checkbox" style={{ width: "auto" }} checked={editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked })} />
              Active for year
            </label>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save scheme"}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="surface flush">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Scheme</th>
                <th>Categories</th>
                <th>Income rule</th>
                <th>Benefits</th>
                <th>Status</th>
                {canEdit && <th style={{ textAlign: "right" }}>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr>
                  <td colSpan={canEdit ? 6 : 5} className="cell-sub">No schemes match your selected filters.</td>
                </tr>
              )}
              {visible.map((s) => (
                <tr key={`${s.academicYear}-${s.schemeCode}`}>
                  <td>
                    <div className="cell-title">{s.name}</div>
                    <div className="cell-sub">
                      {s.schemeCode} · {s.academicYear} · {s.department}
                      {s.referenceOnly ? " · Provisional" : ""}
                    </div>
                  </td>
                  <td>
                    <div>{s.categories.join(", ")}</div>
                    <div className="cell-sub">
                      {s.requiresNcl ? "NCL required" : "No NCL"}
                      {s.minAdmissionYear || s.maxAdmissionYear
                        ? ` · Adm ${s.minAdmissionYear ?? "any"}–${s.maxAdmissionYear ?? "any"}`
                        : ""}
                    </div>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {s.incomeComparison === "lte" ? `≤ ${inr(s.incomeLimit)}` : `> ${inr(s.incomeLimit)}`}
                  </td>
                  <td className="cell-sub">
                    Tuition G:{s.tuitionFeeGirls}% / B:{s.tuitionFeeBoys}%
                    {s.developmentFee > 0 ? ` · Dev ${s.developmentFee}%` : ""}
                    {s.maintenanceAllowance > 0 ? ` · ${s.maintenanceIsUpTo ? "Up to " : ""}${inr(s.maintenanceAllowance)}` : ""}
                  </td>
                  <td>
                    <span className={`status-text ${s.active ? "status-approved" : "status-rejected"}`}>
                      {s.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  {canEdit && (
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setIsNew(false);
                            setEditing(toDraft(s));
                            setFeedback(null);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${s.active ? "btn-danger" : "btn-ghost"}`}
                          disabled={busy}
                          onClick={() => void toggleStatus(s)}
                        >
                          {s.active ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
