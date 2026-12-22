import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import {
  docReadiness,
  statusClass,
  type ApplicationStatus,
  type FixtureApplication,
  type FixtureAuditEntry,
} from "./fixture-data";

const ALL_STATUSES: ApplicationStatus[] = [
  "Pending",
  "Under Verification",
  "Verified",
  "Approved",
  "Returned for Correction",
  "Rejected",
];

export function ApplicationsView({
  applications,
  setApplications,
  audit,
  setAudit,
}: {
  applications: FixtureApplication[];
  setApplications: Dispatch<SetStateAction<FixtureApplication[]>>;
  audit: FixtureAuditEntry[];
  setAudit: Dispatch<SetStateAction<FixtureAuditEntry[]>>;
}) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [remark, setRemark] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; tone: "neutral" | "error" | "success" } | null>(null);

  const selected = applications.find((a) => a.id === selectedId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter && app.status !== statusFilter) return false;
      if (!q) return true;
      return (
        app.id.toLowerCase().includes(q) ||
        app.studentName.toLowerCase().includes(q) ||
        app.erpStudentId.toLowerCase().includes(q) ||
        app.schemeName.toLowerCase().includes(q)
      );
    });
  }, [applications, query, statusFilter]);

  function applyDecision(app: FixtureApplication, nextStatus: ApplicationStatus) {
    const trimmed = remark.trim();
    const { missing } = docReadiness(app);
    if (nextStatus === "Verified" && missing > 0) {
      setFeedback({ text: `Blocked: ${missing} mandatory document${missing === 1 ? " is" : "s are"} missing (BR-11).`, tone: "error" });
      return;
    }
    if ((nextStatus === "Returned for Correction" || nextStatus === "Rejected") && !trimmed) {
      setFeedback({ text: `Enter a remark before marking as ${nextStatus}.`, tone: "error" });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const note = trimmed || `Status changed to ${nextStatus}.`;
    setApplications((list) =>
      list.map((item) =>
        item.id === app.id
          ? {
              ...item,
              status: nextStatus,
              latestRemark: note,
              updatedAt: today,
              history: [...item.history, { status: nextStatus, actor: nextStatus === "Approved" ? "HOD" : "Scholarship Desk", remark: note, at: today }],
            }
          : item,
      ),
    );
    setAudit((entries) => [
      { id: `AUD-${String(entries.length + 1).padStart(3, "0")}`, at: `${today} local`, actor: nextStatus === "Approved" ? "HOD" : "Scholarship Desk", action: `application.${nextStatus.toLowerCase().replace(/\s+/g, "_")}`, target: app.id, detail: note },
      ...entries,
    ]);
    setRemark("");
    setFeedback({ text: `${app.id} updated to ${nextStatus} (synthetic fixture).`, tone: "success" });
  }

  if (selected) {
    const readiness = docReadiness(selected);
    const closed = selected.status === "Approved" || selected.status === "Rejected";
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => { setSelectedId(null); setFeedback(null); setRemark(""); }}>
            ← Back to applications
          </button>
        </div>

        <div className="review-grid">
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="surface">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
                <div>
                  <h2>{selected.studentName}</h2>
                  <p className="cell-sub">{selected.erpStudentId} · {selected.yearOfStudy} · {selected.department}</p>
                </div>
                <span className={`status-text ${statusClass(selected.status)}`}>{selected.status}</span>
              </div>
              <div className="kv-list">
                <div className="kv-row"><span className="kv-key">Application ID</span><span className="kv-val">{selected.id}</span></div>
                <div className="kv-row"><span className="kv-key">Scheme</span><span className="kv-val">{selected.schemeName}</span></div>
                <div className="kv-row"><span className="kv-key">Category</span><span className="kv-val">{selected.category}</span></div>
                <div className="kv-row"><span className="kv-key">Family income</span><span className="kv-val">₹{selected.familyIncome.toLocaleString("en-IN")}</span></div>
                <div className="kv-row"><span className="kv-key">Admission no.</span><span className="kv-val">{selected.admissionNumber}</span></div>
                <div className="kv-row"><span className="kv-key">Documents ready</span><span className="kv-val">{readiness.ready} / {readiness.total}</span></div>
              </div>
            </div>

            <div className="surface">
              <h3 style={{ marginBottom: 12 }}>Status history</h3>
              <div className="timeline">
                {selected.history.map((entry, idx) => (
                  <div className="timeline-item" key={`${entry.at}-${idx}`}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong className={statusClass(entry.status)} style={{ fontSize: 13 }}>{entry.status}</strong>
                      <span className="cell-sub">{entry.at}</span>
                    </div>
                    <p className="cell-sub" style={{ color: "var(--ink-secondary)", marginTop: 2 }}>{entry.remark}</p>
                    <p className="cell-sub">{entry.actor}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className="surface">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <h3>Document checklist</h3>
                <span className="cell-sub">PDF ≤ 256 KB · Original scans</span>
              </div>
              {selected.documents.map((doc) => (
                <div className="doc-row" key={doc.code}>
                  <div>
                    <div className="cell-title" style={{ fontSize: 14 }}>{doc.title}</div>
                    <div className="cell-sub">{doc.detail}</div>
                  </div>
                  <span
                    className={`status-text ${
                      doc.status === "missing" ? "status-missing" : doc.status === "verified" ? "status-verified" : "status-pending"
                    }`}
                    style={{ fontSize: 12 }}
                  >
                    {doc.locked ? "Locked · ERP" : doc.status === "missing" ? "Missing" : doc.status === "uploaded" ? "Uploaded" : "Pending"}
                  </span>
                </div>
              ))}
            </div>

            <div className="surface">
              <h3 style={{ marginBottom: 10 }}>Reviewer decision</h3>
              {feedback && <div className={`feedback ${feedback.tone}`} style={{ marginBottom: 12 }}>{feedback.text}</div>}
              {closed ? (
                <p className="cell-sub">This application is finalized as <strong>{selected.status}</strong>.</p>
              ) : (
                <>
                  <label>
                    Verification remark (required for Return or Reject)
                    <textarea
                      value={remark}
                      onChange={(e) => setRemark(e.target.value)}
                      placeholder="Enter specific document or eligibility remark…"
                    />
                  </label>
                  <div className="action-row">
                    {selected.status === "Pending" && (
                      <button className="btn btn-secondary" type="button" onClick={() => applyDecision(selected, "Under Verification")}>
                        Start verification
                      </button>
                    )}
                    {(selected.status === "Under Verification" || selected.status === "Pending") && (
                      <button className="btn" type="button" onClick={() => applyDecision(selected, "Verified")}>
                        Mark verified
                      </button>
                    )}
                    {selected.status === "Verified" && (
                      <button className="btn" type="button" onClick={() => applyDecision(selected, "Approved")}>
                        Approve (HOD)
                      </button>
                    )}
                    <button className="btn btn-ghost" type="button" onClick={() => applyDecision(selected, "Returned for Correction")}>
                      Return for correction
                    </button>
                    <button className="btn btn-danger" type="button" onClick={() => applyDecision(selected, "Rejected")}>
                      Reject
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="filter-bar">
        <input
          type="search"
          placeholder="Search student, ERP ID, application ID, or scheme…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {ALL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="surface flush">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Scheme</th>
                <th>Docs</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={5} className="cell-sub">No matching applications.</td></tr>
              )}
              {filtered.map((app) => {
                const readiness = docReadiness(app);
                return (
                  <tr key={app.id}>
                    <td>
                      <div className="cell-title">{app.studentName}</div>
                      <div className="cell-sub">{app.erpStudentId} · {app.category}</div>
                    </td>
                    <td>
                      <div style={{ maxWidth: 280 }}>{app.schemeName}</div>
                      <div className="cell-sub">{app.id} · Updated {app.updatedAt}</div>
                    </td>
                    <td>
                      <span className={readiness.missing > 0 ? "status-text status-missing" : "status-text status-verified"}>
                        {readiness.ready} / {readiness.total}
                      </span>
                    </td>
                    <td>
                      <span className={`status-text ${statusClass(app.status)}`}>{app.status}</span>
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <button className="btn btn-secondary btn-sm" type="button" onClick={() => setSelectedId(app.id)}>
                        Review
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <p className="cell-sub">Audit entries recorded in this fixture session: {audit.length}</p>
    </div>
  );
}

export function ReportsView({
  applications,
  audit,
}: {
  applications: FixtureApplication[];
  audit: FixtureAuditEntry[];
}) {
  const byStatus = new Map<string, number>();
  const byCategory = new Map<string, number>();
  let missingDocs = 0;

  for (const app of applications) {
    byStatus.set(app.status, (byStatus.get(app.status) ?? 0) + 1);
    byCategory.set(app.category, (byCategory.get(app.category) ?? 0) + 1);
    if (docReadiness(app).missing > 0) missingDocs++;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="metrics-grid">
        <div className="surface">
          <div className="metric-value accent">{applications.length}</div>
          <div className="metric-label">Total applications</div>
        </div>
        <div className="surface">
          <div className="metric-value">{byStatus.get("Approved") ?? 0}</div>
          <div className="metric-label">Approved</div>
        </div>
        <div className="surface">
          <div className="metric-value">{byStatus.get("Under Verification") ?? 0}</div>
          <div className="metric-label">Under verification</div>
        </div>
        <div className="surface">
          <div className="metric-value" style={{ color: "var(--warning)" }}>{missingDocs}</div>
          <div className="metric-label">Missing documents</div>
        </div>
      </div>

      <div className="review-grid">
        <div className="surface">
          <h3 style={{ marginBottom: 10 }}>By category</h3>
          <div className="kv-list">
            {[...byCategory.entries()].map(([cat, count]) => (
              <div className="kv-row" key={cat}>
                <span className="kv-key">{cat}</span>
                <span className="kv-val">{count}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="surface">
          <h3 style={{ marginBottom: 10 }}>By status</h3>
          <div className="kv-list">
            {[...byStatus.entries()].map(([status, count]) => (
              <div className="kv-row" key={status}>
                <span className="kv-key">{status}</span>
                <span className="kv-val">{count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="surface flush">
        <div style={{ padding: "16px 18px", borderBottom: "1px solid var(--border)" }}>
          <h3>Audit log</h3>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((entry) => (
                <tr key={entry.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{entry.at}</td>
                  <td>{entry.actor}</td>
                  <td style={{ fontWeight: 500 }}>{entry.action}</td>
                  <td>{entry.target}</td>
                  <td className="cell-sub">{entry.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
