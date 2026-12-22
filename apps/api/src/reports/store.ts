export type ReportType =
  | "student_wise"
  | "category_wise"
  | "scheme_eligibility"
  | "pending_documents"
  | "verified_applications"
  | "approved_applications"
  | "rejected_applications"
  | "missing_documents"
  | "income_certificates"
  | "academic_year_history"
  | "staff_verification"
  | "audit"
  | "application_status"
  | "document_checklist";

export const REPORT_TYPES: readonly ReportType[] = [
  "student_wise",
  "category_wise",
  "scheme_eligibility",
  "pending_documents",
  "verified_applications",
  "approved_applications",
  "rejected_applications",
  "missing_documents",
  "income_certificates",
  "academic_year_history",
  "staff_verification",
  "audit",
  "application_status",
  "document_checklist",
];

export function isReportType(value: string | null): value is ReportType {
  return value !== null && (REPORT_TYPES as readonly string[]).includes(value);
}

export interface ReportFilters {
  type: ReportType;
  academicYear?: string;
  category?: string;
  schemeCode?: string;
  status?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface ReportResult {
  type: ReportType;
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
}

export interface UnifiedAuditEntry {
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
}

export interface StudentHistoryReport {
  erpStudentId: string;
  fullName: string;
  academicYears: Array<{
    academicYear: string;
    applications: Array<{
      applicationCode: string;
      schemeCode: string;
      schemeName: string;
      status: string;
      latestRemark: string | null;
      rejectionReason: string | null;
      submittedAt: string | null;
      approvedAt: string | null;
    }>;
    incomeCertificates: Array<{
      certificateNumber: string | null;
      validUntil: string | null;
      verificationStatus: string;
    }>;
  }>;
}

export interface ReportStore {
  getReport(filters: ReportFilters): Promise<ReportResult>;
  getUnifiedAudit(filters: {
    source?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<{
    entries: UnifiedAuditEntry[];
    total: number;
    page: number;
    pageSize: number;
  }>;
  getStudentHistory(erpStudentId: string): Promise<StudentHistoryReport | null>;
}

/** Neutralize Excel/Sheets formula injection and quote per RFC-4180. */
export function csvEscape(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function reportToCsv(report: ReportResult): string {
  const header = report.columns.map((c) => csvEscape(c.label)).join(",");
  const lines = report.rows.map((row) =>
    report.columns.map((c) => csvEscape(row[c.key])).join(","),
  );
  return [header, ...lines].join("\r\n");
}

function paginate<T>(items: T[], page = 1, pageSize = 25): { slice: T[]; total: number; page: number; pageSize: number } {
  const safeSize = Math.min(Math.max(1, Math.floor(pageSize)), 200);
  const safePage = Math.max(1, Math.floor(page));
  const start = (safePage - 1) * safeSize;
  return {
    slice: items.slice(start, start + safeSize),
    total: items.length,
    page: safePage,
    pageSize: safeSize,
  };
}

function matchesQuery(row: Record<string, string | number | null>, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return Object.values(row).some((v) => v !== null && String(v).toLowerCase().includes(needle));
}

export function postgresReportStore(
  query: (text: string, values: unknown[]) => Promise<Record<string, unknown>[]>,
): ReportStore {
  async function loadSummary() {
    const [studRows, appRows, erpDocRows, uploadDocRows] = await Promise.all([
      query("SELECT erp_student_id, category FROM scholardesk.students", []),
      query(
        "SELECT academic_year, category_snapshot, status FROM scholardesk.scholarship_applications WHERE status <> 'draft'",
        [],
      ),
      query(
        "SELECT verification_status, valid_until::text AS valid_until FROM scholardesk.student_erp_documents",
        [],
      ),
      query(
        "SELECT verification_status, valid_until::text AS valid_until FROM scholardesk.document_uploads WHERE is_current = true",
        [],
      ),
    ]);

    const today = new Date().toISOString().slice(0, 10);
    const isExpired = (d: Record<string, unknown>) =>
      typeof d.valid_until === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.valid_until) && d.valid_until < today;

    const allDocs = [...erpDocRows, ...uploadDocRows];
    const missingDocuments = allDocs.filter((d) => d.verification_status === "missing").length;
    const expiredDocuments = allDocs.filter((d) => d.verification_status === "expired" || isExpired(d)).length;

    const byCatMap = new Map<string, { category: string; students: number; applications: number; approved: number }>();
    for (const s of studRows) {
      const cat = String(s.category);
      const entry = byCatMap.get(cat) ?? { category: cat, students: 0, applications: 0, approved: 0 };
      entry.students++;
      byCatMap.set(cat, entry);
    }
    for (const a of appRows) {
      const cat = String(a.category_snapshot);
      const entry = byCatMap.get(cat) ?? { category: cat, students: 0, applications: 0, approved: 0 };
      entry.applications++;
      if (a.status === "approved") entry.approved++;
      byCatMap.set(cat, entry);
    }

    const byYearMap = new Map<string, { academicYear: string; total: number; verified: number; approved: number; rejected: number }>();
    for (const a of appRows) {
      const yr = String(a.academic_year);
      const entry = byYearMap.get(yr) ?? { academicYear: yr, total: 0, verified: 0, approved: 0, rejected: 0 };
      entry.total++;
      if (a.status === "verified") entry.verified++;
      if (a.status === "approved") entry.approved++;
      if (a.status === "rejected") entry.rejected++;
      byYearMap.set(yr, entry);
    }

    const countStatus = (st: string) => appRows.filter((a) => a.status === st).length;

    return {
      students: studRows.length,
      applications: appRows.length,
      pending: countStatus("pending"),
      underVerification: countStatus("under_verification"),
      verified: countStatus("verified"),
      approved: countStatus("approved"),
      returnedForCorrection: countStatus("returned_for_correction"),
      rejected: countStatus("rejected"),
      missingDocuments,
      expiredDocuments,
      byCategory: [...byCatMap.values()].sort((a, b) => a.category.localeCompare(b.category)),
      byYear: [...byYearMap.values()].sort((a, b) => b.academicYear.localeCompare(a.academicYear)),
    };
  }

  return {
    async getReport(filters) {
      const summary = await loadSummary();
      const q = filters.q?.trim() ?? "";
      const year = filters.academicYear?.trim() ?? "";
      const cat = filters.category?.trim().toUpperCase() ?? "";
      const scheme = filters.schemeCode?.trim().toUpperCase() ?? "";
      const status = filters.status?.trim() ?? "";

      let title = "";
      let srsId = "";
      let columns: Array<{ key: string; label: string }> = [];
      let allRows: Array<Record<string, string | number | null>> = [];

      switch (filters.type) {
        case "student_wise": {
          title = "Student-wise Scholarship Report";
          srsId = "REP-01";
          columns = [
            { key: "erpStudentId", label: "ERP ID" },
            { key: "fullName", label: "Student" },
            { key: "department", label: "Department" },
            { key: "category", label: "Category" },
            { key: "familyIncome", label: "Income (INR)" },
            { key: "applications", label: "Applications" },
            { key: "approved", label: "Approved" },
            { key: "latestStatus", label: "Latest Status" },
          ];
          const data = await query(
            `SELECT s.erp_student_id, s.full_name, s.department, s.category, s.family_income,
                    count(a.id)::int AS apps,
                    count(a.id) FILTER (WHERE a.status = 'approved')::int AS approved,
                    (SELECT a2.status FROM scholardesk.scholarship_applications a2
                     WHERE a2.erp_student_id = s.erp_student_id AND a2.status <> 'draft'
                     ORDER BY a2.updated_at DESC LIMIT 1) AS latest_status
             FROM scholardesk.students s
             LEFT JOIN scholardesk.scholarship_applications a
               ON a.erp_student_id = s.erp_student_id AND a.status <> 'draft'
               ${year ? "AND a.academic_year = $1" : ""}
             GROUP BY s.erp_student_id
             ORDER BY s.erp_student_id ASC`,
            year ? [year] : [],
          );
          allRows = data
            .filter((r) => !cat || String(r.category).toUpperCase() === cat)
            .map((r) => ({
              erpStudentId: String(r.erp_student_id),
              fullName: String(r.full_name),
              department: String(r.department),
              category: String(r.category),
              familyIncome: Number(r.family_income),
              applications: Number(r.apps),
              approved: Number(r.approved),
              latestStatus: r.latest_status ? String(r.latest_status) : "none",
            }));
          break;
        }

        case "category_wise": {
          title = "Category-wise Scholarship Report";
          srsId = "REP-02";
          columns = [
            { key: "category", label: "Category" },
            { key: "students", label: "Students" },
            { key: "applications", label: "Applications" },
            { key: "approved", label: "Approved" },
          ];
          allRows = summary.byCategory
            .filter((c) => !cat || c.category.toUpperCase() === cat)
            .map((c) => ({
              category: c.category,
              students: c.students,
              applications: c.applications,
              approved: c.approved,
            }));
          break;
        }

        case "scheme_eligibility": {
          title = "Scheme-wise Eligibility Report";
          srsId = "REP-03";
          columns = [
            { key: "academicYear", label: "Academic Year" },
            { key: "schemeCode", label: "Scheme Code" },
            { key: "schemeName", label: "Scheme Name" },
            { key: "eligible", label: "Eligible" },
            { key: "conditional", label: "Conditional" },
            { key: "notEligible", label: "Not Eligible" },
          ];
          const data = await query(
            `SELECT e.academic_year, e.scheme_code, COALESCE(s.name, e.scheme_code) AS name,
                    count(*) FILTER (WHERE e.outcome = 'eligible')::int AS eligible,
                    count(*) FILTER (WHERE e.outcome = 'conditional')::int AS conditional,
                    count(*) FILTER (WHERE e.outcome = 'not_eligible')::int AS not_eligible
             FROM scholardesk.eligibility_evaluations e
             LEFT JOIN scholardesk.scholarship_schemes s
               ON s.scheme_code = e.scheme_code AND s.academic_year = e.academic_year
             GROUP BY e.academic_year, e.scheme_code, s.name
             ORDER BY e.academic_year DESC, e.scheme_code ASC`,
            [],
          );
          allRows = data
            .filter((r) => (!year || String(r.academic_year) === year) && (!scheme || String(r.scheme_code) === scheme))
            .map((r) => ({
              academicYear: String(r.academic_year),
              schemeCode: String(r.scheme_code),
              schemeName: String(r.name),
              eligible: Number(r.eligible),
              conditional: Number(r.conditional),
              notEligible: Number(r.not_eligible),
            }));
          break;
        }

        case "pending_documents":
        case "missing_documents":
        case "document_checklist": {
          title =
            filters.type === "pending_documents"
              ? "Pending Document Report"
              : filters.type === "missing_documents"
              ? "Missing Document Report"
              : "Scholarship Document Checklist Report";
          srsId =
            filters.type === "pending_documents"
              ? "REP-04"
              : filters.type === "missing_documents"
              ? "REP-08"
              : "REP-14";
          columns = [
            { key: "erpStudentId", label: "ERP ID" },
            { key: "studentName", label: "Student" },
            { key: "docCode", label: "Document Code" },
            { key: "title", label: "Document" },
            { key: "academicYear", label: "Academic Year" },
            { key: "status", label: "Status" },
            { key: "validUntil", label: "Valid Until" },
          ];
          const data = await query(
            `SELECT d.erp_student_id, s.full_name, d.doc_code, d.title, d.academic_year,
                    d.verification_status, d.valid_until::text AS valid_until
             FROM scholardesk.student_erp_documents d
             JOIN scholardesk.students s ON s.erp_student_id = d.erp_student_id
             UNION ALL
             SELECT u.erp_student_id, s.full_name, u.doc_code, COALESCE(m.title, u.doc_code),
                    u.academic_year, u.verification_status, u.valid_until::text AS valid_until
             FROM scholardesk.document_uploads u
             JOIN scholardesk.students s ON s.erp_student_id = u.erp_student_id
             LEFT JOIN scholardesk.document_master m ON m.doc_code = u.doc_code
             WHERE u.is_current = true
             ORDER BY 1 ASC, 3 ASC`,
            [],
          );
          const today = new Date().toISOString().slice(0, 10);
          allRows = data
            .map((r) => {
              const validUntil = r.valid_until ? String(r.valid_until) : null;
              const expired = validUntil !== null && validUntil < today;
              return {
                erpStudentId: String(r.erp_student_id),
                studentName: String(r.full_name),
                docCode: String(r.doc_code),
                title: String(r.title),
                academicYear: String(r.academic_year),
                status: expired ? "expired" : String(r.verification_status),
                validUntil,
              };
            })
            .filter((r) => {
              if (year && r.academicYear !== year) return false;
              if (filters.type === "pending_documents") return r.status === "pending" || r.status === "pending_review" || r.status === "returned";
              if (filters.type === "missing_documents") return r.status === "missing" || r.status === "expired" || r.status === "invalid";
              return true;
            });
          break;
        }

        case "verified_applications":
        case "approved_applications":
        case "rejected_applications":
        case "application_status": {
          title =
            filters.type === "verified_applications"
              ? "Verified Application Report"
              : filters.type === "approved_applications"
              ? "Approved Application Report"
              : filters.type === "rejected_applications"
              ? "Rejected Application Report"
              : "Application Status Report";
          srsId =
            filters.type === "verified_applications"
              ? "REP-05"
              : filters.type === "approved_applications"
              ? "REP-06"
              : filters.type === "rejected_applications"
              ? "REP-07"
              : "REP-13";
          columns = [
            { key: "applicationCode", label: "Application ID" },
            { key: "erpStudentId", label: "ERP ID" },
            { key: "studentName", label: "Student" },
            { key: "academicYear", label: "Academic Year" },
            { key: "schemeCode", label: "Scheme" },
            { key: "category", label: "Category" },
            { key: "status", label: "Status" },
            { key: "remarks", label: "Remark / Reason" },
          ];
          const data = await query(
            `SELECT a.application_code, a.erp_student_id, s.full_name, a.academic_year,
                    a.scheme_code, a.category_snapshot, a.status,
                    COALESCE(a.rejection_reason, a.latest_remark) AS remarks
             FROM scholardesk.scholarship_applications a
             JOIN scholardesk.students s ON s.erp_student_id = a.erp_student_id
             WHERE a.status <> 'draft'
             ORDER BY a.updated_at DESC, a.id DESC`,
            [],
          );
          const wantedStatus =
            filters.type === "verified_applications"
              ? "verified"
              : filters.type === "approved_applications"
              ? "approved"
              : filters.type === "rejected_applications"
              ? "rejected"
              : status;
          allRows = data
            .map((r) => ({
              applicationCode: String(r.application_code),
              erpStudentId: String(r.erp_student_id),
              studentName: String(r.full_name),
              academicYear: String(r.academic_year),
              schemeCode: String(r.scheme_code),
              category: String(r.category_snapshot),
              status: String(r.status),
              remarks: r.remarks ? String(r.remarks) : null,
            }))
            .filter(
              (r) =>
                (!wantedStatus || r.status === wantedStatus) &&
                (!year || r.academicYear === year) &&
                (!cat || r.category.toUpperCase() === cat) &&
                (!scheme || r.schemeCode === scheme),
            );
          break;
        }

        case "income_certificates": {
          title = "Income Certificate Report";
          srsId = "REP-09";
          columns = [
            { key: "erpStudentId", label: "ERP ID" },
            { key: "studentName", label: "Student" },
            { key: "academicYear", label: "Academic Year" },
            { key: "certificateNumber", label: "Certificate No." },
            { key: "validUntil", label: "Valid Until" },
            { key: "status", label: "Status" },
          ];
          const data = await query(
            `SELECT ic.erp_student_id, s.full_name, ic.academic_year,
                    ic.certificate_number, ic.valid_until::text AS valid_until, ic.verification_status
             FROM scholardesk.income_certificate_records ic
             JOIN scholardesk.students s ON s.erp_student_id = ic.erp_student_id
             ORDER BY ic.academic_year DESC, ic.erp_student_id ASC`,
            [],
          );
          allRows = data
            .map((r) => ({
              erpStudentId: String(r.erp_student_id),
              studentName: String(r.full_name),
              academicYear: String(r.academic_year),
              certificateNumber: r.certificate_number ? String(r.certificate_number) : null,
              validUntil: r.valid_until ? String(r.valid_until) : null,
              status: String(r.verification_status),
            }))
            .filter((r) => !year || r.academicYear === year);
          break;
        }

        case "academic_year_history": {
          title = "Academic Year-wise Scholarship History";
          srsId = "REP-10";
          columns = [
            { key: "academicYear", label: "Academic Year" },
            { key: "total", label: "Total Applications" },
            { key: "verified", label: "Verified" },
            { key: "approved", label: "Approved" },
            { key: "rejected", label: "Rejected" },
          ];
          allRows = summary.byYear
            .filter((y) => !year || y.academicYear === year)
            .map((y) => ({
              academicYear: y.academicYear,
              total: y.total,
              verified: y.verified,
              approved: y.approved,
              rejected: y.rejected,
            }));
          break;
        }

        case "staff_verification": {
          title = "Staff Verification Report";
          srsId = "REP-11";
          columns = [
            { key: "actorSubject", label: "Staff Subject" },
            { key: "actorRole", label: "Role" },
            { key: "actions", label: "Total Actions" },
            { key: "verifications", label: "Verified" },
            { key: "approvals", label: "Approved" },
            { key: "returns", label: "Returned" },
            { key: "rejections", label: "Rejected" },
          ];
          const data = await query(
            `SELECT actor_subject, actor_role,
                    count(*)::int AS actions,
                    count(*) FILTER (WHERE action = 'application.verified')::int AS verifications,
                    count(*) FILTER (WHERE action = 'application.approved')::int AS approvals,
                    count(*) FILTER (WHERE action = 'application.returned_for_correction')::int AS returns,
                    count(*) FILTER (WHERE action = 'application.rejected')::int AS rejections
             FROM scholardesk.application_audit_log
             WHERE actor_role IN ('verifier', 'hod', 'admin')
             GROUP BY actor_subject, actor_role
             ORDER BY actions DESC`,
            [],
          );
          allRows = data.map((r) => ({
            actorSubject: String(r.actor_subject),
            actorRole: String(r.actor_role),
            actions: Number(r.actions),
            verifications: Number(r.verifications),
            approvals: Number(r.approvals),
            returns: Number(r.returns),
            rejections: Number(r.rejections),
          }));
          break;
        }

        case "audit": {
          title = "Audit Report";
          srsId = "REP-12";
          columns = [
            { key: "createdAt", label: "Time" },
            { key: "source", label: "Source" },
            { key: "recordRef", label: "Record" },
            { key: "actorRole", label: "Role" },
            { key: "action", label: "Action" },
            { key: "stateChange", label: "Change" },
            { key: "remarks", label: "Remarks" },
          ];
          const unified = await this.getUnifiedAudit({ q, page: 1, pageSize: 200 });
          allRows = unified.entries.map((e) => ({
            createdAt: e.createdAt,
            source: e.source,
            recordRef: e.recordRef,
            actorRole: e.actorRole,
            action: e.action,
            stateChange: e.previousState ? `${e.previousState} -> ${e.nextState ?? ""}` : e.nextState,
            remarks: e.remarks,
          }));
          break;
        }
      }

      const filtered = allRows.filter((r) => matchesQuery(r, q));
      const paged = paginate(filtered, filters.page, filters.pageSize);
      return {
        type: filters.type,
        title,
        srsId,
        columns,
        rows: paged.slice,
        total: paged.total,
        page: paged.page,
        pageSize: paged.pageSize,
        summary,
      };
    },

    async getUnifiedAudit(filters) {
      const [appLogs, docLogs, accLogs, syncLogs] = await Promise.all([
        query(
          `SELECT id::text, application_code AS ref, actor_subject, actor_role, action,
                  previous_status AS prev_state, next_status AS next_state, remarks, created_at::text AS created_at
           FROM scholardesk.application_audit_log
           ORDER BY created_at DESC LIMIT 100`,
          [],
        ),
        query(
          `SELECT id::text, (erp_student_id || ' · ' || doc_code) AS ref, actor_subject, actor_role, action,
                  NULL::text AS prev_state, NULL::text AS next_state, remarks, created_at::text AS created_at
           FROM scholardesk.document_audit_log
           ORDER BY created_at DESC LIMIT 100`,
          [],
        ),
        query(
          `SELECT id::text, target_subject AS ref, actor_subject, 'admin' AS actor_role, action,
                  previous_role AS prev_state, next_role AS next_state,
                  ('enabled=' || next_enabled::text) AS remarks, created_at::text AS created_at
           FROM scholardesk.account_audit_log
           ORDER BY created_at DESC LIMIT 100`,
          [],
        ),
        query(
          `SELECT id::text, mode AS ref, actor_subject, 'admin' AS actor_role,
                  ('erp.' || status) AS action, NULL AS prev_state, students_synced::text AS next_state,
                  summary AS remarks, created_at::text AS created_at
           FROM scholardesk.erp_sync_log
           ORDER BY created_at DESC LIMIT 50`,
          [],
        ),
      ]);

      const combined: UnifiedAuditEntry[] = [
        ...appLogs.map((r) => ({
          id: `app-${r.id}`,
          source: "application" as const,
          recordRef: r.ref ? String(r.ref) : null,
          actorSubject: String(r.actor_subject),
          actorRole: String(r.actor_role),
          action: String(r.action),
          previousState: r.prev_state ? String(r.prev_state) : null,
          nextState: r.next_state ? String(r.next_state) : null,
          remarks: r.remarks ? String(r.remarks) : null,
          createdAt: String(r.created_at),
        })),
        ...docLogs.map((r) => ({
          id: `doc-${r.id}`,
          source: "document" as const,
          recordRef: r.ref ? String(r.ref) : null,
          actorSubject: String(r.actor_subject),
          actorRole: String(r.actor_role),
          action: String(r.action),
          previousState: r.prev_state ? String(r.prev_state) : null,
          nextState: r.next_state ? String(r.next_state) : null,
          remarks: r.remarks ? String(r.remarks) : null,
          createdAt: String(r.created_at),
        })),
        ...accLogs.map((r) => ({
          id: `acc-${r.id}`,
          source: "account" as const,
          recordRef: r.ref ? String(r.ref) : null,
          actorSubject: String(r.actor_subject),
          actorRole: String(r.actor_role),
          action: String(r.action),
          previousState: r.prev_state ? String(r.prev_state) : null,
          nextState: r.next_state ? String(r.next_state) : null,
          remarks: r.remarks ? String(r.remarks) : null,
          createdAt: String(r.created_at),
        })),
        ...syncLogs.map((r) => ({
          id: `erp-${r.id}`,
          source: "erp" as const,
          recordRef: r.ref ? String(r.ref) : null,
          actorSubject: String(r.actor_subject),
          actorRole: String(r.actor_role),
          action: String(r.action),
          previousState: null,
          nextState: r.next_state ? `${r.next_state} record(s)` : null,
          remarks: r.remarks ? String(r.remarks) : null,
          createdAt: String(r.created_at),
        })),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      const sourceFilter = filters.source?.trim() ?? "";
      const needle = filters.q?.trim().toLowerCase() ?? "";
      const filtered = combined.filter((e) => {
        if (sourceFilter && e.source !== sourceFilter) return false;
        if (!needle) return true;
        return (
          e.action.toLowerCase().includes(needle) ||
          (e.recordRef?.toLowerCase().includes(needle) ?? false) ||
          (e.remarks?.toLowerCase().includes(needle) ?? false) ||
          e.actorSubject.toLowerCase().includes(needle)
        );
      });

      const paged = paginate(filtered, filters.page, filters.pageSize);
      return {
        entries: paged.slice,
        total: paged.total,
        page: paged.page,
        pageSize: paged.pageSize,
      };
    },

    async getStudentHistory(erpStudentId) {
      const [student] = await query(
        "SELECT erp_student_id, full_name FROM scholardesk.students WHERE erp_student_id = $1",
        [erpStudentId],
      );
      if (!student) return null;

      const [apps, incomeCerts] = await Promise.all([
        query(
          `SELECT application_code, academic_year, scheme_code, scheme_name, status,
                  latest_remark, rejection_reason, submitted_at::text AS submitted_at, approved_at::text AS approved_at
           FROM scholardesk.scholarship_applications
           WHERE erp_student_id = $1
           ORDER BY academic_year DESC, updated_at DESC`,
          [erpStudentId],
        ),
        query(
          `SELECT academic_year, certificate_number, valid_until::text AS valid_until, verification_status
           FROM scholardesk.income_certificate_records
           WHERE erp_student_id = $1
           ORDER BY academic_year DESC`,
          [erpStudentId],
        ),
      ]);

      const years = new Set<string>();
      for (const a of apps) years.add(String(a.academic_year));
      for (const c of incomeCerts) years.add(String(c.academic_year));

      const academicYears = [...years]
        .sort((a, b) => b.localeCompare(a))
        .map((yr) => ({
          academicYear: yr,
          applications: apps
            .filter((a) => String(a.academic_year) === yr)
            .map((a) => ({
              applicationCode: String(a.application_code),
              schemeCode: String(a.scheme_code),
              schemeName: String(a.scheme_name),
              status: String(a.status),
              latestRemark: a.latest_remark ? String(a.latest_remark) : null,
              rejectionReason: a.rejection_reason ? String(a.rejection_reason) : null,
              submittedAt: a.submitted_at ? String(a.submitted_at) : null,
              approvedAt: a.approved_at ? String(a.approved_at) : null,
            })),
          incomeCertificates: incomeCerts
            .filter((c) => String(c.academic_year) === yr)
            .map((c) => ({
              certificateNumber: c.certificate_number ? String(c.certificate_number) : null,
              validUntil: c.valid_until ? String(c.valid_until) : null,
              verificationStatus: String(c.verification_status),
            })),
        }));

      return {
        erpStudentId: String(student.erp_student_id),
        fullName: String(student.full_name),
        academicYears,
      };
    },
  };
}
