import { useCallback, useEffect, useState } from "react";

type ChecklistDoc = {
  docCode: string;
  title: string;
  group: string;
  permanent: boolean;
  locked: boolean;
  mandatory: boolean;
  academicYear: string;
  source: "erp" | "upload" | "none";
  status: string;
  expired: boolean;
  certificateNumber: string | null;
  validUntil: string | null;
  remarks: string | null;
  previewUrl: string | null;
  uploadId: string | null;
  version: number | null;
  fileName: string | null;
  sizeBytes: number | null;
};

type HistoryItem = {
  uploadId: string;
  title: string;
  academicYear: string;
  version: number;
  isCurrent: boolean;
  fileName: string;
  certificateNumber: string | null;
  verificationStatus: string;
  verificationRemarks: string | null;
  uploadedAt: string;
  previewUrl: string;
};

type ChecklistData = {
  erpStudentId: string;
  academicYear: string;
  summary: {
    mandatoryTotal: number;
    mandatoryReady: number;
    missingCount: number;
    expiredCount: number;
    returnedCount: number;
  };
  documents: ChecklistDoc[];
  history: HistoryItem[];
};

function badgeClass(status: string): string {
  if (status === "verified") return "status-approved";
  if (status === "missing" || status === "expired" || status === "invalid") return "status-rejected";
  return "status-pending";
}

function labelFor(status: string): string {
  return status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function DocumentsPanel({
  erpStudentId,
  token,
  isAdmin,
  onChanged,
}: {
  erpStudentId: string;
  token: string;
  isAdmin: boolean;
  onChanged?: () => void;
}) {
  const [data, setData] = useState<ChecklistData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [unlockReasons, setUnlockReasons] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/staff/students/${encodeURIComponent(erpStudentId)}/documents`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error("Could not load document checklist.");
      setData(await res.json() as ChecklistData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load documents.");
    } finally {
      setLoading(false);
    }
  }, [erpStudentId, token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function preview(url: string) {
    setFeedback(null);
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as { error?: string };
        setFeedback({ text: body.error ?? "Preview unavailable.", tone: "error" });
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      window.open(objUrl, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
    } catch {
      setFeedback({ text: "Could not open document preview.", tone: "error" });
    }
  }

  async function reviewUpload(uploadId: string, status: "verified" | "returned" | "invalid") {
    setBusyKey(uploadId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/staff/documents/${uploadId}/verify`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status, remarks: remarks[uploadId] ?? "" }),
        signal: AbortSignal.timeout(8000),
      });
      const body = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) {
        setFeedback({ text: body.error ?? "Verification failed.", tone: "error" });
        return;
      }
      await load();
      onChanged?.();
      setFeedback({ text: `Document marked ${labelFor(status)}.`, tone: "success" });
    } catch {
      setFeedback({ text: "Could not submit document decision.", tone: "error" });
    } finally {
      setBusyKey(null);
    }
  }

  async function unlockDoc(docCode: string) {
    setBusyKey(docCode);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/students/${encodeURIComponent(erpStudentId)}/documents/${docCode}/unlock`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ reason: unlockReasons[docCode] ?? "" }),
        signal: AbortSignal.timeout(8000),
      });
      const body = await res.json().catch(() => ({})) as { error?: string };
      if (!res.ok) {
        setFeedback({ text: body.error ?? "Could not unlock document.", tone: "error" });
        return;
      }
      await load();
      onChanged?.();
      setFeedback({ text: `${docCode} unlocked for authorised correction (DOC-02).`, tone: "success" });
    } catch {
      setFeedback({ text: "Unlock request failed.", tone: "error" });
    } finally {
      setBusyKey(null);
    }
  }

  if (loading) return <div className="surface"><p className="cell-sub" role="status">Loading document checklist…</p></div>;
  if (error || !data) return <div className="surface"><p className="feedback error">{error ?? "No checklist data."}</p></div>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="surface">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div>
            <h3>Document checklist & verification ({data.academicYear})</h3>
            <p className="cell-sub">
              {data.summary.mandatoryReady} / {data.summary.mandatoryTotal} mandatory ready · {data.summary.missingCount} missing · {data.summary.expiredCount} expired · {data.summary.returnedCount} returned
            </p>
          </div>
          <span className="cell-sub">PDF only · Max 256 KB · Original scans</span>
        </div>

        {feedback && <div className={`feedback ${feedback.tone}`} style={{ marginBottom: 12 }}>{feedback.text}</div>}

        {data.documents.map((doc) => (
          <div key={doc.docCode} style={{ padding: "12px 0", borderBottom: "1px solid var(--border-light)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
              <div>
                <div className="cell-title" style={{ fontSize: 14 }}>
                  {doc.title}
                  {doc.locked && <span className="cell-sub" style={{ marginLeft: 8, fontWeight: 500 }}>Locked · Read-only</span>}
                </div>
                <div className="cell-sub">
                  {doc.certificateNumber ? `${doc.certificateNumber} · ` : ""}
                  {doc.validUntil ? `Valid till ${doc.validUntil} · ` : ""}
                  {doc.fileName ? `${doc.fileName} (${Math.ceil((doc.sizeBytes ?? 0) / 1024)} KB) · ` : ""}
                  Source: {doc.source.toUpperCase()}
                </div>
                {doc.remarks && <div className="cell-sub" style={{ color: doc.expired ? "var(--danger)" : "var(--warning)", marginTop: 2 }}>{doc.remarks}</div>}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className={`status-text ${badgeClass(doc.status)}`} style={{ fontSize: 12 }}>{labelFor(doc.status)}</span>
                {doc.previewUrl && (
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => void preview(doc.previewUrl!)}>
                    Preview
                  </button>
                )}
              </div>
            </div>

            {doc.uploadId && doc.status !== "verified" && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
                <input
                  style={{ flex: "1 1 220px" }}
                  placeholder="Verification remark (required for Return / Invalid)"
                  value={remarks[doc.uploadId] ?? ""}
                  onChange={(e) => setRemarks((p) => ({ ...p, [doc.uploadId!]: e.target.value }))}
                />
                <button className="btn btn-sm" type="button" disabled={busyKey === doc.uploadId} onClick={() => void reviewUpload(doc.uploadId!, "verified")}>Verify</button>
                <button className="btn btn-ghost btn-sm" type="button" disabled={busyKey === doc.uploadId} onClick={() => void reviewUpload(doc.uploadId!, "returned")}>Return</button>
                <button className="btn btn-danger btn-sm" type="button" disabled={busyKey === doc.uploadId} onClick={() => void reviewUpload(doc.uploadId!, "invalid")}>Invalid</button>
              </div>
            )}

            {isAdmin && doc.locked && (doc.source === "erp" || doc.source === "upload") && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8 }}>
                <input
                  style={{ flex: "1 1 220px" }}
                  placeholder="Reason to unlock permanent document (DOC-02)"
                  value={unlockReasons[doc.docCode] ?? ""}
                  onChange={(e) => setUnlockReasons((p) => ({ ...p, [doc.docCode]: e.target.value }))}
                />
                <button className="btn btn-ghost btn-sm" type="button" disabled={busyKey === doc.docCode} onClick={() => void unlockDoc(doc.docCode)}>
                  Unlock exception
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {data.history.length > 0 && (
        <div className="surface flush">
          <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)" }}><h3>Upload version history</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Document</th><th>Version / Year</th><th>Certificate</th><th>Status</th><th style={{ textAlign: "right" }}>File</th></tr></thead>
              <tbody>
                {data.history.map((h) => (
                  <tr key={h.uploadId}>
                    <td><div className="cell-title" style={{ fontSize: 13 }}>{h.title}</div><div className="cell-sub">{h.fileName}</div></td>
                    <td>v{h.version} · {h.academicYear}{h.isCurrent ? " (current)" : ""}</td>
                    <td>{h.certificateNumber ?? "—"}</td>
                    <td><span className={`status-text ${badgeClass(h.verificationStatus)}`} style={{ fontSize: 12 }}>{labelFor(h.verificationStatus)}</span></td>
                    <td style={{ textAlign: "right" }}>
                      <button className="btn btn-secondary btn-sm" type="button" onClick={() => void preview(h.previewUrl)}>Preview</button>
                    </td>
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
