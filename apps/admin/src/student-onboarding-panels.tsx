import { useState } from "react";

type ImportRowError = { row: number; erpStudentId: string | null; error: string };
type ImportPreviewRow = {
  erpStudentId: string;
  fullName: string;
  admissionNumber: string;
  category: string;
  familyIncome: number;
  yearOfStudy: string;
  department: string;
  email: string | null;
};
type ImportReport = {
  dryRun: boolean;
  validCount: number;
  importedCount: number;
  linkedCount: number;
  errorCount: number;
  errors: ImportRowError[];
  preview: ImportPreviewRow[];
  syncLog?: { summary: string };
};

const CSV_TEMPLATE = [
  "erpStudentId,fullName,admissionNumber,admissionYear,admissionType,course,department,academicYear,yearOfStudy,category,subCategory,familyIncome,gender,email,phone,dateOfBirth,semester,examName,percentage,resultStatus,docCode,docTitle,docType,docStatus,certificateNumber,validUntil,permanent",
  'KKWP26-CO-0001,"Student Full Name",ADM-2026-0001,2026,CAP Round I,"Diploma in Computer Engineering","Computer Engineering",2026-27,FY,OBC,,180000,boy,student@example.edu,+91 90000 00000,2008-05-10,Sem I,FY Winter 2026,82.5,Pass,CASTE_CERT,"Caste Certificate",permanent,verified,CST-2024-0001,,true',
].join("\r\n");

export function CsvImportPanel({
  token,
  onDone,
  onClose,
}: {
  token: string;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("");
  const [autoLinkByEmail, setAutoLinkByEmail] = useState(true);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function downloadTemplate() {
    const blob = new Blob([CSV_TEMPLATE], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "scholardesk-students-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setReport(null);
    setError(null);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Upload a UTF-8 .csv file. In Excel, use File → Save As → CSV UTF-8.");
      return;
    }
    setFileName(file.name);
    setCsvText(await file.text());
  }

  async function submit(dryRun: boolean) {
    if (!csvText.trim()) {
      setError("Select a CSV file first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/students/import", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ csv: csvText, dryRun, autoLinkByEmail }),
        signal: AbortSignal.timeout(20000),
      });
      const data = await res.json().catch(() => ({})) as ImportReport & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Import request failed.");
      setReport(data);
      if (!dryRun) {
        onDone(data.syncLog?.summary ?? `Imported ${data.importedCount} student record(s).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not process CSV.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="surface" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h3>Import students from CSV (Option A · ERP-01A)</h3>
          <p className="cell-sub">Upload an official college export (.csv UTF-8). Excel users: Save As → CSV UTF-8 first.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={downloadTemplate}>Download template</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
        <input type="file" accept=".csv,text/csv" onChange={(e) => void onFile(e)} style={{ maxWidth: 340 }} />
        <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <input type="checkbox" style={{ width: "auto" }} checked={autoLinkByEmail} onChange={(e) => setAutoLinkByEmail(e.target.checked)} />
          Auto-link matching sign-in emails
        </label>
        {fileName && <span className="cell-sub">Selected: {fileName}</span>}
      </div>

      {error && <div className="feedback error">{error}</div>}

      <div className="action-row" style={{ marginTop: 0 }}>
        <button type="button" className="btn btn-secondary" disabled={busy || !csvText} onClick={() => void submit(true)}>
          {busy ? "Checking…" : "Validate (dry run)"}
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || !report || !report.dryRun || report.validCount === 0}
          onClick={() => void submit(false)}
        >
          Import {report?.validCount ?? 0} valid row(s)
        </button>
      </div>

      {report && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className={`feedback ${report.errorCount > 0 ? "error" : "success"}`}>
            {report.dryRun ? "Dry run preview: " : "Import complete: "}
            {report.validCount} valid · {report.errorCount} error(s)
            {!report.dryRun && ` · ${report.importedCount} saved · ${report.linkedCount} linked`}
          </div>
          {report.errors.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Row</th><th>ERP ID</th><th>Error</th></tr></thead>
                <tbody>
                  {report.errors.slice(0, 25).map((e, i) => (
                    <tr key={`${e.row}-${i}`}>
                      <td>{e.row > 0 ? e.row : "DB"}</td>
                      <td>{e.erpStudentId ?? "—"}</td>
                      <td style={{ color: "var(--danger)" }}>{e.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {report.dryRun && report.preview.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead><tr><th>ERP ID</th><th>Name</th><th>Admission no.</th><th>Category / Income</th><th>Dept / Year</th></tr></thead>
                <tbody>
                  {report.preview.map((row) => (
                    <tr key={row.erpStudentId}>
                      <td>{row.erpStudentId}</td>
                      <td><div className="cell-title">{row.fullName}</div><div className="cell-sub">{row.email ?? "No email"}</div></td>
                      <td>{row.admissionNumber}</td>
                      <td>{row.category} · ₹{row.familyIncome.toLocaleString("en-IN")}</td>
                      <td>{row.yearOfStudy} · {row.department}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ManualStudentPanel({
  token,
  onDone,
  onClose,
}: {
  token: string;
  onDone: (message: string) => void;
  onClose: () => void;
}) {
  const [form, setForm] = useState({
    erpStudentId: "",
    fullName: "",
    admissionNumber: "",
    admissionYear: "2026",
    admissionType: "CAP Round I",
    course: "Diploma in Computer Engineering",
    department: "Computer Engineering",
    academicYear: "2026-27",
    yearOfStudy: "FY",
    category: "OPEN",
    subCategory: "",
    familyIncome: "",
    gender: "boy",
    email: "",
    phone: "",
    dateOfBirth: "",
    accountEmail: "",
    semester: "",
    examName: "",
    percentage: "",
    resultStatus: "Pass",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const academicRecords =
        form.semester.trim() && form.examName.trim()
          ? [{
              academicYear: form.academicYear.trim(),
              semester: form.semester.trim(),
              examName: form.examName.trim(),
              percentage: form.percentage.trim() ? Number(form.percentage) : null,
              resultStatus: form.resultStatus.trim() || "Pass",
            }]
          : [];

      const res = await fetch("/api/admin/students", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          erpStudentId: form.erpStudentId,
          fullName: form.fullName,
          admissionNumber: form.admissionNumber,
          admissionYear: Number(form.admissionYear),
          admissionType: form.admissionType,
          course: form.course,
          department: form.department,
          academicYear: form.academicYear,
          yearOfStudy: form.yearOfStudy,
          category: form.category,
          subCategory: form.subCategory,
          familyIncome: Number(form.familyIncome),
          gender: form.gender,
          email: form.email,
          phone: form.phone,
          dateOfBirth: form.dateOfBirth,
          accountEmail: form.accountEmail.trim() || undefined,
          academicRecords,
        }),
        signal: AbortSignal.timeout(10000),
      });
      const data = await res.json().catch(() => ({})) as { profile?: { erpStudentId: string }; linked?: boolean; error?: string };
      if (!res.ok || !data.profile) throw new Error(data.error ?? "Could not save student.");
      onDone(`Saved ${data.profile.erpStudentId}${data.linked ? " and linked sign-in account." : "."}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save student.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="surface" onSubmit={(e) => void save(e)} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <h3>Add student record manually (Option B · ERP-01B)</h3>
          <p className="cell-sub">Create or update a single verified student record and optionally link it to a signed-in account by email.</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>
      </div>

      {error && <div className="feedback error">{error}</div>}

      <div className="year-form">
        <label>ERP Student ID *<input required placeholder="KKWP26-CO-0001" value={form.erpStudentId} onChange={(e) => setForm({ ...form, erpStudentId: e.target.value })} /></label>
        <label>Full name *<input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></label>
        <label>Admission no. *<input required value={form.admissionNumber} onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })} /></label>
        <label>Admission year *<input required type="number" min={2000} max={2100} value={form.admissionYear} onChange={(e) => setForm({ ...form, admissionYear: e.target.value })} /></label>
        <label>Admission type<input value={form.admissionType} onChange={(e) => setForm({ ...form, admissionType: e.target.value })} /></label>
        <label>Course *<input required value={form.course} onChange={(e) => setForm({ ...form, course: e.target.value })} /></label>
        <label>Department *<input required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></label>
        <label>Academic year *<input required placeholder="2026-27" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} /></label>
        <label>Year of study *
          <select value={form.yearOfStudy} onChange={(e) => setForm({ ...form, yearOfStudy: e.target.value })}>
            <option value="FY">FY</option>
            <option value="SY">SY</option>
            <option value="TY">TY</option>
          </select>
        </label>
        <label>Category *
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {["OPEN", "OBC", "SC", "ST", "VJNT", "SBC", "EBC", "EWS", "SEBC", "MINORITY"].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label>Sub-category<input value={form.subCategory} onChange={(e) => setForm({ ...form, subCategory: e.target.value })} /></label>
        <label>Family income (₹) *<input required type="number" min={0} value={form.familyIncome} onChange={(e) => setForm({ ...form, familyIncome: e.target.value })} /></label>
        <label>Gender
          <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
            <option value="boy">Boy</option>
            <option value="girl">Girl</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>Student email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Phone<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
        <label>Date of birth<input type="date" value={form.dateOfBirth} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} /></label>
      </div>

      <div className="year-form">
        <label style={{ gridColumn: "span 2" }}>Link sign-in account by email (optional)<input type="email" placeholder="Signed-in Neon Auth email" value={form.accountEmail} onChange={(e) => setForm({ ...form, accountEmail: e.target.value })} /></label>
        <label>Semester (optional)<input placeholder="Sem I" value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} /></label>
        <label>Exam name (optional)<input placeholder="FY Winter 2026" value={form.examName} onChange={(e) => setForm({ ...form, examName: e.target.value })} /></label>
        <label>Percentage<input type="number" min={0} max={100} step="0.1" value={form.percentage} onChange={(e) => setForm({ ...form, percentage: e.target.value })} /></label>
        <label>Result<input value={form.resultStatus} onChange={(e) => setForm({ ...form, resultStatus: e.target.value })} /></label>
      </div>

      <div className="form-actions">
        <button type="submit" className="btn" disabled={busy}>{busy ? "Saving…" : "Save student"}</button>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

export function AdminRecordEditors({
  erpStudentId,
  token,
  defaultAcademicYear,
  onUpdated,
}: {
  erpStudentId: string;
  token: string;
  defaultAcademicYear: string;
  onUpdated: (message: string) => void;
}) {
  const [acad, setAcad] = useState({ academicYear: defaultAcademicYear, semester: "", examName: "", percentage: "", resultStatus: "Pass" });
  const [doc, setDoc] = useState({ docCode: "CASTE_CERT", title: "Caste Certificate", docType: "permanent", academicYear: defaultAcademicYear, verificationStatus: "verified", certificateNumber: "", validUntil: "", permanent: true });
  const [busy, setBusy] = useState<"acad" | "doc" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function saveAcad(e: React.FormEvent) {
    e.preventDefault();
    setBusy("acad");
    setError(null);
    try {
      const res = await fetch(`/api/admin/students/${encodeURIComponent(erpStudentId)}/academic-records`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...acad, percentage: acad.percentage.trim() ? Number(acad.percentage) : null }),
        signal: AbortSignal.timeout(8000),
      });
      const body = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not save academic record.");
      setAcad({ ...acad, semester: "", examName: "", percentage: "" });
      onUpdated("Academic record saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save academic record.");
    } finally {
      setBusy(null);
    }
  }

  async function saveDoc(e: React.FormEvent) {
    e.preventDefault();
    setBusy("doc");
    setError(null);
    try {
      const res = await fetch(`/api/admin/students/${encodeURIComponent(erpStudentId)}/documents`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(doc),
        signal: AbortSignal.timeout(8000),
      });
      const body = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Could not save document metadata.");
      setDoc({ ...doc, certificateNumber: "", validUntil: "" });
      onUpdated(`Recorded ${doc.docCode} (${doc.verificationStatus}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save document metadata.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {error && <div className="feedback error">{error}</div>}
      <div className="review-grid">
        <form className="surface" onSubmit={(e) => void saveAcad(e)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h3>Add academic record</h3>
          <div className="year-form">
            <label>Year<input required value={acad.academicYear} onChange={(e) => setAcad({ ...acad, academicYear: e.target.value })} /></label>
            <label>Semester<input required placeholder="Sem II" value={acad.semester} onChange={(e) => setAcad({ ...acad, semester: e.target.value })} /></label>
            <label>Exam name<input required placeholder="FY Summer 2026" value={acad.examName} onChange={(e) => setAcad({ ...acad, examName: e.target.value })} /></label>
            <label>Percentage<input type="number" min={0} max={100} step="0.1" value={acad.percentage} onChange={(e) => setAcad({ ...acad, percentage: e.target.value })} /></label>
            <label>Result<input value={acad.resultStatus} onChange={(e) => setAcad({ ...acad, resultStatus: e.target.value })} /></label>
          </div>
          <div className="form-actions"><button type="submit" className="btn btn-secondary btn-sm" disabled={busy !== null}>Save academic record</button></div>
        </form>

        <form className="surface" onSubmit={(e) => void saveDoc(e)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h3>Record existing document metadata</h3>
          <div className="year-form">
            <label>Code<input required value={doc.docCode} onChange={(e) => setDoc({ ...doc, docCode: e.target.value.toUpperCase() })} /></label>
            <label>Title<input required value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} /></label>
            <label>Type
              <select value={doc.docType} onChange={(e) => setDoc({ ...doc, docType: e.target.value, permanent: e.target.value === "permanent" })}>
                <option value="permanent">Permanent</option>
                <option value="annual">Annual</option>
                <option value="academic">Academic</option>
                <option value="conditional">Conditional</option>
              </select>
            </label>
            <label>Status
              <select value={doc.verificationStatus} onChange={(e) => setDoc({ ...doc, verificationStatus: e.target.value })}>
                <option value="verified">Verified</option>
                <option value="pending">Pending</option>
                <option value="missing">Missing</option>
                <option value="expired">Expired</option>
              </select>
            </label>
            <label>Certificate no.<input value={doc.certificateNumber} onChange={(e) => setDoc({ ...doc, certificateNumber: e.target.value })} /></label>
            <label>Valid until<input type="date" value={doc.validUntil} onChange={(e) => setDoc({ ...doc, validUntil: e.target.value })} /></label>
          </div>
          <div className="form-actions"><button type="submit" className="btn btn-secondary btn-sm" disabled={busy !== null}>Save document record</button></div>
        </form>
      </div>
    </div>
  );
}
