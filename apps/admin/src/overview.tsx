import { useEffect, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  FileSpreadsheet,
  CircleCheck,
  Link2,
  Users,
  ClipboardList,
} from "lucide-react";
import type { Summary } from "./live-applications-view";
import { readRoster, type Candidate } from "./cap-panel";

type Go = (page: "students" | "applications" | "accounts" | "reports", filter?: string) => void;

export function Overview({
  token,
  admin,
  summary,
  go,
}: {
  token: string;
  admin: boolean;
  summary: Summary;
  go: Go;
}) {
  const [rows, setRows] = useState<Candidate[]>();
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!admin) return;
    let active = true;
    setFailed(false);
    readRoster(token)
      .then((data) => {
        if (active) setRows(data.rows);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [admin, token, refresh]);
  const linked = rows?.filter((r) => r.email || r.completed).length ?? 0;
  const complete = rows?.filter((r) => r.completed).length ?? 0;
  const remaining = (rows?.length ?? 0) - linked;
  const queue = [
    ["Pending review", "pending", summary.pending, "#d49a3e"],
    ["Under verification", "under_verification", summary.underVerification, "#527eb8"],
    ["Verified", "verified", summary.verified, "#4a9d92"],
    ["Approved", "approved", summary.approved, "#0d7258"],
    ["Returned", "returned_for_correction", summary.returnedForCorrection, "#b97847"],
    ["Rejected", "rejected", summary.rejected, "#bc5252"],
  ] as const;
  const years = [...new Set(rows?.map((row) => row.academic_year))];
  const needsLink = admin && remaining > 0;
  const title = needsLink
    ? `${remaining} student${remaining === 1 ? "" : "s"} to link`
    : admin && rows?.length === 0
      ? "Import your student roster"
      : summary.pending
        ? `${summary.pending} awaiting review`
        : "Scholarship applications";
  return (
    <div className="overview">
      <section className="desk-hero">
        <div className="hero-copy">
          <span className="eyebrow">{needsLink ? "Student onboarding" : "Next step"}</span>
          <h2>{title}</h2>
          <p>
            {needsLink
              ? "Match each Application ID to a verified student email so the student can finish their profile."
              : admin && rows?.length === 0
                ? "Choose the Civil Engineering CAP Round I workbook."
                : "Check the review queue and follow up on student submissions."}
          </p>
          <button
            className="btn"
            onClick={() =>
              needsLink
                ? go("students", "unlinked")
                : admin && rows?.length === 0
                  ? go("students")
                  : go("applications", summary.pending ? "pending" : "")
            }
          >
            {needsLink
              ? "Link accounts"
              : admin && rows?.length === 0
                ? "Open roster"
                : "Review applications"}
            <ArrowRight size={17} />
          </button>
        </div>
        <svg
          className="campus"
          viewBox="0 0 420 190"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <defs>
            <g id="wing">
              <path d="M0 156V80H110V156M-5 80V73H110M0 115H109" />
              {[10, 35, 60, 85].map((x) => (
                <path key={x} d={`M${x} 90h13v17h-13z M${x} 125h13v20h-13z`} />
              ))}
            </g>
          </defs>
          <use href="#wing" x="28" />
          <use href="#wing" transform="translate(392 0) scale(-1 1)" />
          <path d="M137 156V67H283V156M125 67L210 24L295 67ZM148 60L210 31L272 60ZM132 68V76H288V68M21 157H399M10 163H410M0 170H420M192 156V115A18 18 0 0 1 228 115V156M210 98V156M192 116H228" />
          <circle cx="210" cy="48" r="7" />
          {[146, 168, 242, 264].map((x) => (
            <path key={x} d={`M${x} 77h11v79h-11z m-3 5h17m-17 68h17`} />
          ))}
        </svg>
      </section>
      {admin &&
        (failed ? (
          <div className="surface">
            Could not load the roster.{" "}
            <button className="btn btn-ghost" onClick={() => setRefresh(refresh + 1)}>
              Retry
            </button>
          </div>
        ) : !rows ? (
          <div role="status">Loading roster…</div>
        ) : (
          <div className="desk-stats">
            {(
              [
                [Users, "Excel roster", rows.length, ""],
                [Link2, "Accounts linked", linked, "linked"],
                [CircleCheck, "Profiles complete", complete, "complete"],
              ] as const
            ).map(([Icon, label, value, filter]) => (
              <button className="surface stat" key={label} onClick={() => go("students", filter)}>
                <span className="tile">
                  <Icon size={22} />
                </span>
                <span>
                  {label}
                  <strong>{value}</strong>
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        ))}
      <div className="dashboard-grid">
        <section className="surface">
          <div className="block-head">
            <h2>
              <ClipboardList size={20} />
              Application status
            </h2>
            <button className="text-action" onClick={() => go("applications")}>
              View all <ArrowRight size={15} />
            </button>
          </div>
          <p className="cell-sub">
            All academic years · {summary.total} submitted
          </p>
          {queue.map(([name, key, value, color]) => (
            <button key={key} className="queue-item" onClick={() => go("applications", key)}>
              <span>{name}</span>
              <span className="mini-bar">
                <i style={{ background: color, width: (value / Math.max(1, summary.total)) * 100 + "%" }} />
              </span>
              <strong>{value}</strong>
              <ChevronRight size={14} />
            </button>
          ))}
        </section>
        <section className="surface">
          <div className="block-head">
            <h2>
              {admin ? (
                <>
                  <FileSpreadsheet size={20} />
                  Student onboarding
                </>
              ) : (
                "Quick links"
              )}
            </h2>
          </div>
          {admin && <p className="cell-sub">Civil Engineering · CAP Round I {years.join(", ")}</p>}
          {(admin
            ? ([
                ["Approve student access", "Review requests in Users & access", () => go("accounts")],
                [
                  "Link accounts",
                  rows ? `${remaining} waiting for a verified email` : "Open Excel roster",
                  () => go("students", "unlinked"),
                ],
                [
                  "Check profile completion",
                  rows ? `${linked - complete} waiting for student details` : "Open linked accounts",
                  () => go("students", "waiting"),
                ],
                [
                  "Review submitted profiles",
                  "Check category, income and documents",
                  () => go("students", "profiles"),
                ],
              ] as const)
            : ([
                ["Student profiles", "Review details and documents", () => go("students")],
                ["Reports", "View scholarship data", () => go("reports")],
              ] as const)
          ).map(([name, detail, action], i) => (
            <button className="step-link" key={name} onClick={action}>
              <span>{i + 1}</span>
              <span>
                <b>{name}</b>
                <small>{detail}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}
