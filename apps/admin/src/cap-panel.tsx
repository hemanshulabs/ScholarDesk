import { useCallback, useEffect, useState } from "react";
import { parseCap } from "./cap-workbook";

export type Candidate = {
  application_id: string;
  full_name: string;
  category: string;
  academic_year: string;
  email?: string;
  completed?: boolean;
  confirmed_category?: string;
};
const categories = ["OPEN", "OBC", "SC", "ST", "VJNT", "SBC", "EBC", "EWS", "SEBC", "MINORITY"];

export async function readRoster(token: string, payload?: object) {
  const headers: Record<string, string> = { Authorization: "Bearer " + token };
  if (payload) headers["Content-Type"] = "application/json";
  const response = await fetch("/api/admin/cap", {
    method: payload ? "POST" : "GET",
    headers,
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(20000),
    redirect: "error",
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not load the list.");
  return result;
}

export function CapPanel({
  token,
  initialFilter,
  onOpen,
}: {
  token: string;
  initialFilter: string;
  onOpen: (id: string) => void;
}) {
  const [filter, setFilter] = useState(initialFilter);
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [rows, setRows] = useState<Candidate[]>([]);
  const [preview, setPreview] = useState<ReturnType<typeof parseCap> | null>(null);
  const [selected, setSelected] = useState<Candidate | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const request = useCallback((payload?: object) => readRoster(token, payload), [token]);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setMessage("");
    void request()
      .then((data) => {
        if (active) setRows(data.rows);
      })
      .catch(() => {
        if (active) setMessage("Could not load candidates. Try refreshing the roster.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request, retry]);

  async function readFile(file: File) {
    setBusy(true);
    setPreview(null);
    setSelected(null);
    setMessage("");
    try {
      if (file.size > 2_000_000 || !/\.xlsx$/i.test(file.name))
        throw new Error("Choose an .xlsx file up to 2 MB.");
      const read = (await import("read-excel-file")).default;
      setPreview(parseCap(await read(file)));
      setQuery("");
      setFilter("");
      setYear("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to read workbook.");
    } finally {
      setBusy(false);
    }
  }

  async function save(payload: object) {
    setBusy(true);
    try {
      const result = await request(payload);
      setMessage(
        result.linked
          ? "Account linked. The student can now complete their profile."
          : `Added ${result.imported} candidates. Skipped ${(preview?.candidates.length ?? 0) - result.imported} existing records.`,
      );
      setPreview(null);
      setSelected(null);
      setRows((await request()).rows);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const displayed: Candidate[] = preview?.candidates ?? rows;
  const items = displayed.filter((row) => {
    const linked = Boolean(row.email || row.completed);
    return (
      (!year || year === row.academic_year) &&
      (!filter ||
        (filter === "unlinked" && !linked) ||
        (filter === "waiting" && linked && !row.completed) ||
        (filter === "linked" && linked) ||
        (filter === "complete" && row.completed)) &&
      [row.application_id, row.full_name, row.email, row.category].some((v) =>
        v?.toLowerCase().includes(query.trim().toLowerCase()),
      )
    );
  });
  const years = [...new Set(displayed.map((r) => r.academic_year))];
  const existing = new Set(rows.map((row) => row.application_id));
  const additions = preview?.candidates.filter((row) => !existing.has(row.application_id)).length ?? 0;
  return (
    <section className="surface roster">
      <div className="block-head">
        <div>
          <h2>
            {preview ? "Review workbook" : "Excel roster"} · {displayed.length}
          </h2>
          <p className="cell-sub">
            Civil Engineering · CAP Round I · {years.join(", ") || "No year selected"}
          </p>
        </div>
        <div className="roster-actions">
          <button className="btn btn-ghost" disabled={busy || loading} onClick={() => setRetry(retry + 1)}>
            Refresh
          </button>
          <button
            className="btn"
            disabled={busy || loading}
            onClick={() => document.getElementById("workbook")?.click()}
          >
            Import Excel
          </button>
          <input
            hidden
            id="workbook"
            aria-label="CAP Excel workbook"
            type="file"
            accept=".xlsx"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file);
              event.target.value = "";
            }}
          />
        </div>
      </div>
      {preview && (
        <div className="import-review">
          <span>
            {additions} new · {preview.candidates.length - additions} existing · {preview.vacant} vacant
            excluded. Existing IDs stay unchanged.
          </span>
          <button
            className="btn"
            disabled={busy || !additions || loading}
            onClick={() => void save({ rows: preview.candidates })}
          >
            Import candidates
          </button>
          <button
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => {
              setPreview(null);
              setYear("");
              setQuery("");
            }}
          >
            Cancel
          </button>
        </div>
      )}
      <div className="roster-actions">
        <input
          type="search"
          aria-label="Search roster"
          placeholder="Search by name, Application ID or email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {!preview && (
          <select aria-label="Account status" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All accounts</option>
            <option value="unlinked">Not linked</option>
            <option value="linked">All linked</option>
            <option value="waiting">Profile pending</option>
            <option value="complete">Profile complete</option>
          </select>
        )}
        {years.length > 1 && (
          <select aria-label="Academic year" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">All years</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        )}
      </div>
      {message && !selected && <p role="status">{message}</p>}
      {loading ? (
        <p role="status">Loading roster…</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Application ID</th>
                <th>Category</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.application_id}>
                  <td>
                    <div className="cell-title">{row.full_name}</div>
                    <small>{row.email}</small>
                  </td>
                  <td>
                    {row.application_id}
                    {years.length > 1 && <small>{row.academic_year}</small>}
                  </td>
                  <td>
                    {row.category}
                    {row.confirmed_category && row.confirmed_category !== row.category && (
                      <small>Confirmed · {row.confirmed_category}</small>
                    )}
                  </td>
                  <td>
                    <span
                      className={"roster-state " + (row.completed ? "complete" : row.email ? "waiting" : "")}
                    >
                      {preview
                        ? existing.has(row.application_id)
                          ? "Existing"
                          : "New"
                        : row.completed
                          ? "Complete"
                          : row.email
                            ? "Profile pending"
                            : "Not linked"}
                    </span>
                  </td>
                  <td>
                    {preview ? (
                      "—"
                    ) : row.completed ? (
                      <button className="text-action" onClick={() => onOpen(row.application_id)}>
                        View profile
                      </button>
                    ) : row.email ? (
                      "Awaiting student"
                    ) : (
                      <button
                        className="btn btn-secondary btn-sm"
                        disabled={busy}
                        onClick={() => {
                          setSelected(row);
                          setMessage("");
                        }}
                      >
                        Link account
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!items.length && (
            <p className="empty">
              {displayed.length
                ? "No matching students. Change the search or account filter."
                : "No candidates yet. Import the CAP Round I workbook."}
            </p>
          )}
        </div>
      )}
      {selected && (
        <dialog
          className="link-dialog"
          aria-labelledby="link-heading"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) setSelected(null);
          }}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void save({
                id: selected.application_id,
                email: data.get("email"),
                category: data.get("category"),
              });
            }}
          >
            <h2 id="link-heading">Link student account</h2>
            <div>
              <strong>{selected.full_name}</strong>
              <p className="cell-sub">
                {selected.application_id} · {selected.category} · {selected.academic_year}
              </p>
            </div>
            <p>
              Check the Application ID with the student. Use the verified email of an approved Student
              account.
            </p>
            <label>
              Sign-in email
              <input name="email" type="email" required autoComplete="off" />
            </label>
            <label>
              Confirm scholarship category
              <select
                name="category"
                required
                defaultValue={categories.includes(selected.category) ? selected.category : ""}
              >
                <option value="">Choose category</option>
                {categories.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            {!categories.includes(selected.category) && (
              <p className="cell-sub">
                CAP category is <strong>{selected.category}</strong>. Confirm the matching scholarship
                category (for example NT-B/NT-C/NT-D → VJNT, SBC/OBC → SBC or OBC).
              </p>
            )}
            {message && <p role="alert">{message}</p>}
            <div className="roster-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => {
                  setSelected(null);
                  setMessage("");
                }}
              >
                Cancel
              </button>
              <button className="btn" disabled={busy}>
                {busy ? "Saving…" : "Confirm link"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </section>
  );
}
