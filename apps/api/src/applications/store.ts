import type { Role } from "../foundation.ts";
import type { SchemeStore } from "../schemes/store.ts";

export type ApplicationStatus =
  | "draft"
  | "pending"
  | "under_verification"
  | "verified"
  | "approved"
  | "returned_for_correction"
  | "rejected";

export type StaffAction = "start_review" | "verify" | "approve" | "return" | "reject";

export interface ApplicationHistoryEntry {
  id: string;
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  actorSubject: string;
  actorRole: string;
  remarks: string | null;
  createdAt: string;
}

export interface ApplicationAuditEntry {
  id: string;
  applicationId: string | null;
  applicationCode: string | null;
  erpStudentId: string | null;
  actorSubject: string;
  actorRole: string;
  action: string;
  previousStatus: string | null;
  nextStatus: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface ApplicationRecord {
  id: string;
  applicationCode: string;
  erpStudentId: string;
  studentName: string | null;
  department: string | null;
  yearOfStudy: string | null;
  academicYear: string;
  schemeCode: string;
  schemeName: string;
  status: ApplicationStatus;
  studentNote: string | null;
  latestRemark: string | null;
  rejectionReason: string | null;
  missingDocCodes: string[];
  categorySnapshot: string;
  incomeSnapshot: number;
  submittedAt: string | null;
  verifiedBySubject: string | null;
  verifiedAt: string | null;
  approvedBySubject: string | null;
  approvedAt: string | null;
  rejectedBySubject: string | null;
  rejectedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationDetail extends ApplicationRecord {
  history: ApplicationHistoryEntry[];
  allowedActions: StaffAction[];
}

export interface ApplicationSummary {
  total: number;
  draft: number;
  pending: number;
  underVerification: number;
  verified: number;
  approved: number;
  returnedForCorrection: number;
  rejected: number;
}

export type ApplicationResult<T> =
  | ({ ok: true } & T)
  | { ok: false; status: 400 | 403 | 404 | 409; error: string };

export interface ApplicationStore {
  listForStudent(erpStudentId: string): Promise<{
    applications: ApplicationRecord[];
    summary: ApplicationSummary;
  }>;
  listForStaff(filters?: {
    status?: string;
    academicYear?: string;
    schemeCode?: string;
    q?: string;
  }): Promise<{
    applications: ApplicationRecord[];
    summary: ApplicationSummary;
  }>;
  getByCode(applicationCode: string, viewerRole: Role): Promise<ApplicationDetail | null>;
  createOrSaveDraft(params: {
    erpStudentId: string;
    schemeCode: string;
    academicYear?: string;
    submit: boolean;
    studentNote?: string;
    actorSubject: string;
    actorRole: Role;
    schemeStore: SchemeStore;
  }): Promise<ApplicationResult<{ application: ApplicationDetail }>>;
  submitOrResubmit(params: {
    applicationCode: string;
    erpStudentId: string;
    studentNote?: string;
    actorSubject: string;
    actorRole: Role;
    schemeStore: SchemeStore;
  }): Promise<ApplicationResult<{ application: ApplicationDetail }>>;
  transitionByStaff(params: {
    applicationCode: string;
    action: StaffAction;
    remarks?: string;
    actorSubject: string;
    actorRole: Role;
    schemeStore: SchemeStore;
  }): Promise<ApplicationResult<{ application: ApplicationDetail }>>;
  listAudit(): Promise<ApplicationAuditEntry[]>;
}

const ACTION_TARGET: Record<StaffAction, ApplicationStatus> = {
  start_review: "under_verification",
  verify: "verified",
  approve: "approved",
  return: "returned_for_correction",
  reject: "rejected",
};

const TRANSITIONS: Record<ApplicationStatus, Partial<Record<StaffAction, Role[]>>> = {
  draft: {},
  pending: {
    start_review: ["verifier", "hod", "admin"],
    return: ["verifier", "hod", "admin"],
    reject: ["verifier", "hod", "admin"],
  },
  under_verification: {
    verify: ["verifier", "hod", "admin"],
    return: ["verifier", "hod", "admin"],
    reject: ["verifier", "hod", "admin"],
  },
  verified: {
    approve: ["hod", "admin"],
    return: ["hod", "admin"],
    reject: ["hod", "admin"],
  },
  returned_for_correction: {},
  approved: {},
  rejected: {},
};

export function isStaffAction(value: unknown): value is StaffAction {
  return value === "start_review" || value === "verify" || value === "approve" || value === "return" || value === "reject";
}

function allowedActionsFor(status: ApplicationStatus, role: Role): StaffAction[] {
  const map = TRANSITIONS[status];
  return (Object.keys(map) as StaffAction[]).filter((action) => map[action]?.includes(role));
}

function mapApp(row: Record<string, unknown>): ApplicationRecord {
  return {
    id: String(row.id),
    applicationCode: String(row.application_code),
    erpStudentId: String(row.erp_student_id),
    studentName: row.student_name ? String(row.student_name) : null,
    department: row.department ? String(row.department) : null,
    yearOfStudy: row.year_of_study ? String(row.year_of_study) : null,
    academicYear: String(row.academic_year),
    schemeCode: String(row.scheme_code),
    schemeName: String(row.scheme_name),
    status: row.status as ApplicationStatus,
    studentNote: row.student_note ? String(row.student_note) : null,
    latestRemark: row.latest_remark ? String(row.latest_remark) : null,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    missingDocCodes: (row.missing_doc_codes as string[]) ?? [],
    categorySnapshot: String(row.category_snapshot),
    incomeSnapshot: Number(row.income_snapshot),
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
    verifiedBySubject: row.verified_by_subject ? String(row.verified_by_subject) : null,
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    approvedBySubject: row.approved_by_subject ? String(row.approved_by_subject) : null,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    rejectedBySubject: row.rejected_by_subject ? String(row.rejected_by_subject) : null,
    rejectedAt: row.rejected_at ? String(row.rejected_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function summarize(apps: ApplicationRecord[]): ApplicationSummary {
  return {
    total: apps.length,
    draft: apps.filter((a) => a.status === "draft").length,
    pending: apps.filter((a) => a.status === "pending").length,
    underVerification: apps.filter((a) => a.status === "under_verification").length,
    verified: apps.filter((a) => a.status === "verified").length,
    approved: apps.filter((a) => a.status === "approved").length,
    returnedForCorrection: apps.filter((a) => a.status === "returned_for_correction").length,
    rejected: apps.filter((a) => a.status === "rejected").length,
  };
}

function makeCode(academicYear: string, id: string): string {
  const yearPart = academicYear.slice(0, 4);
  return `APP-${yearPart}-${String(id).padStart(4, "0")}`;
}

export function postgresApplicationStore(
  query: (text: string, values: unknown[]) => Promise<Record<string, unknown>[]>,
): ApplicationStore {
  async function loadHistory(applicationId: string): Promise<ApplicationHistoryEntry[]> {
    const rows = await query(
      `SELECT id::text, from_status, to_status, actor_subject, actor_role, remarks, created_at::text AS created_at
       FROM scholardesk.application_status_history
       WHERE application_id = $1
       ORDER BY created_at ASC, id ASC`,
      [applicationId],
    );
    return rows.map((r) => ({
      id: String(r.id),
      fromStatus: r.from_status ? (String(r.from_status) as ApplicationStatus) : null,
      toStatus: String(r.to_status) as ApplicationStatus,
      actorSubject: String(r.actor_subject),
      actorRole: String(r.actor_role),
      remarks: r.remarks ? String(r.remarks) : null,
      createdAt: String(r.created_at),
    }));
  }

  async function logEvent(params: {
    applicationId: string;
    applicationCode: string;
    erpStudentId: string;
    fromStatus: ApplicationStatus | null;
    toStatus: ApplicationStatus;
    actorSubject: string;
    actorRole: Role;
    action: string;
    remarks: string | null;
  }) {
    await query(
      `INSERT INTO scholardesk.application_status_history (
         application_id, from_status, to_status, actor_subject, actor_role, remarks
       ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [params.applicationId, params.fromStatus, params.toStatus, params.actorSubject, params.actorRole, params.remarks],
    );
    await query(
      `INSERT INTO scholardesk.application_audit_log (
         application_id, application_code, erp_student_id, actor_subject, actor_role,
         action, previous_status, next_status, remarks
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        params.applicationId,
        params.applicationCode,
        params.erpStudentId,
        params.actorSubject,
        params.actorRole,
        params.action,
        params.fromStatus,
        params.toStatus,
        params.remarks,
      ],
    );
  }

  async function getFull(applicationCode: string, viewerRole: Role): Promise<ApplicationDetail | null> {
    const [row] = await query(
      `SELECT a.*, s.full_name AS student_name, s.department, s.year_of_study
       FROM scholardesk.scholarship_applications a
       JOIN scholardesk.students s ON s.erp_student_id = a.erp_student_id
       WHERE a.application_code = $1`,
      [applicationCode],
    );
    if (!row) return null;
    const base = mapApp(row);
    const history = await loadHistory(base.id);
    return {
      ...base,
      history,
      allowedActions: allowedActionsFor(base.status, viewerRole),
    };
  }

  return {
    async listForStudent(erpStudentId) {
      const rows = await query(
        `SELECT a.*, s.full_name AS student_name, s.department, s.year_of_study
         FROM scholardesk.scholarship_applications a
         JOIN scholardesk.students s ON s.erp_student_id = a.erp_student_id
         WHERE a.erp_student_id = $1
         ORDER BY a.updated_at DESC, a.id DESC`,
        [erpStudentId],
      );
      const applications = rows.map(mapApp);
      return { applications, summary: summarize(applications) };
    },

    async listForStaff(filters = {}) {
      const rows = await query(
        `SELECT a.*, s.full_name AS student_name, s.department, s.year_of_study
         FROM scholardesk.scholarship_applications a
         JOIN scholardesk.students s ON s.erp_student_id = a.erp_student_id
         WHERE a.status <> 'draft'
         ORDER BY
           CASE a.status
             WHEN 'pending' THEN 0
             WHEN 'under_verification' THEN 1
             WHEN 'verified' THEN 2
             WHEN 'returned_for_correction' THEN 3
             WHEN 'approved' THEN 4
             ELSE 5
           END,
           a.updated_at DESC, a.id DESC`,
        [],
      );
      const all = rows.map(mapApp);
      const summary = summarize(all);

      const q = filters.q?.trim().toLowerCase() ?? "";
      const status = filters.status?.trim() ?? "";
      const year = filters.academicYear?.trim() ?? "";
      const scheme = filters.schemeCode?.trim().toUpperCase() ?? "";

      const applications = all.filter((a) => {
        if (status && a.status !== status) return false;
        if (year && a.academicYear !== year) return false;
        if (scheme && a.schemeCode !== scheme) return false;
        if (!q) return true;
        return (
          a.applicationCode.toLowerCase().includes(q) ||
          a.erpStudentId.toLowerCase().includes(q) ||
          (a.studentName?.toLowerCase().includes(q) ?? false) ||
          a.schemeName.toLowerCase().includes(q)
        );
      });
      return { applications, summary };
    },

    async getByCode(applicationCode, viewerRole) {
      return getFull(applicationCode, viewerRole);
    },

    async createOrSaveDraft({ erpStudentId, schemeCode, academicYear, submit, studentNote, actorSubject, actorRole, schemeStore }) {
      const report = await schemeStore.evaluateForStudent(erpStudentId, academicYear);
      if (!report) {
        return { ok: false, status: 404, error: "Student ERP profile not found." };
      }
      const scheme = report.schemes.find((s) => s.schemeCode === schemeCode.trim().toUpperCase());
      if (!scheme) {
        return { ok: false, status: 404, error: `Scheme ${schemeCode} is not active for A.Y. ${report.academicYear}.` };
      }
      if (scheme.outcome === "not_eligible") {
        return { ok: false, status: 400, error: `Not eligible for ${scheme.name}: ${scheme.reasons.join(" ")}` };
      }

      const [existing] = await query(
        `SELECT application_code, status FROM scholardesk.scholarship_applications
         WHERE erp_student_id = $1 AND academic_year = $2 AND scheme_code = $3`,
        [erpStudentId, report.academicYear, scheme.schemeCode],
      );
      if (existing) {
        return {
          ok: false,
          status: 409,
          error: `An application (${existing.application_code}) already exists for ${scheme.schemeCode} in A.Y. ${report.academicYear}.`,
        };
      }

      const nextStatus: ApplicationStatus = submit ? "pending" : "draft";
      const missingDocs = scheme.missingDocuments.map((d) => d.docCode);
      if (submit && missingDocs.length > 0) {
        return {
          ok: false,
          status: 409,
          error: `Upload all required documents before submitting: ${missingDocs.join(", ")}. You can save this application as a draft first.`,
        };
      }
      const trimmedNote = studentNote?.trim() || null;
      const tempCode = `TMP-${crypto.randomUUID().slice(0, 12)}`;

      const [inserted] = await query(
        `INSERT INTO scholardesk.scholarship_applications (
           application_code, erp_student_id, academic_year, scheme_code, scheme_name,
           status, student_note, missing_doc_codes, category_snapshot, income_snapshot,
           submitted_at, created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9, $10,
           CASE WHEN $6 = 'pending' THEN now() ELSE NULL END, now(), now()
         )
         RETURNING id::text`,
        [
          tempCode,
          erpStudentId,
          report.academicYear,
          scheme.schemeCode,
          scheme.name,
          nextStatus,
          trimmedNote,
          missingDocs,
          report.category,
          report.familyIncome,
        ],
      );

      const appId = String(inserted.id);
      const applicationCode = makeCode(report.academicYear, appId);
      await query(
        "UPDATE scholardesk.scholarship_applications SET application_code = $2 WHERE id = $1",
        [appId, applicationCode],
      );

      await logEvent({
        applicationId: appId,
        applicationCode,
        erpStudentId,
        fromStatus: null,
        toStatus: nextStatus,
        actorSubject,
        actorRole,
        action: submit ? "application.submitted" : "application.draft_saved",
        remarks: trimmedNote,
      });

      const detail = await getFull(applicationCode, actorRole);
      return detail ? { ok: true, application: detail } : { ok: false, status: 404, error: "Could not load application." };
    },

    async submitOrResubmit({ applicationCode, erpStudentId, studentNote, actorSubject, actorRole, schemeStore }) {
      const [row] = await query(
        "SELECT * FROM scholardesk.scholarship_applications WHERE application_code = $1",
        [applicationCode],
      );
      if (!row) return { ok: false, status: 404, error: "Application not found." };
      if (actorRole === "student" && String(row.erp_student_id) !== erpStudentId) {
        return { ok: false, status: 403, error: "Access denied" };
      }

      const prevStatus = String(row.status) as ApplicationStatus;
      if (prevStatus !== "draft" && prevStatus !== "returned_for_correction") {
        return {
          ok: false,
          status: 409,
          error: `Only draft or returned applications can be submitted (current: ${prevStatus.replace(/_/g, " ")}).`,
        };
      }

      const report = await schemeStore.evaluateForStudent(String(row.erp_student_id), String(row.academic_year));
      const scheme = report?.schemes.find((s) => s.schemeCode === String(row.scheme_code));
      if (scheme && scheme.outcome === "not_eligible") {
        return { ok: false, status: 400, error: `No longer eligible: ${scheme.reasons.join(" ")}` };
      }

      const missingDocs = scheme ? scheme.missingDocuments.map((d) => d.docCode) : ((row.missing_doc_codes as string[]) ?? []);
      if (missingDocs.length > 0) {
        return {
          ok: false,
          status: 409,
          error: `Upload all required documents before submitting: ${missingDocs.join(", ")}.`,
        };
      }
      const trimmedNote = studentNote?.trim() || (row.student_note ? String(row.student_note) : null);

      await query(
        `UPDATE scholardesk.scholarship_applications
         SET status = 'pending',
             student_note = $2,
             missing_doc_codes = $3,
             submitted_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [row.id, trimmedNote, missingDocs],
      );

      await logEvent({
        applicationId: String(row.id),
        applicationCode,
        erpStudentId: String(row.erp_student_id),
        fromStatus: prevStatus,
        toStatus: "pending",
        actorSubject,
        actorRole,
        action: prevStatus === "returned_for_correction" ? "application.resubmitted" : "application.submitted",
        remarks: trimmedNote,
      });

      const detail = await getFull(applicationCode, actorRole);
      return detail ? { ok: true, application: detail } : { ok: false, status: 404, error: "Application not found." };
    },

    async transitionByStaff({ applicationCode, action, remarks, actorSubject, actorRole, schemeStore }) {
      const [row] = await query(
        "SELECT * FROM scholardesk.scholarship_applications WHERE application_code = $1",
        [applicationCode],
      );
      if (!row) return { ok: false, status: 404, error: "Application not found." };

      const fromStatus = String(row.status) as ApplicationStatus;
      const allowedRoles = TRANSITIONS[fromStatus][action];
      if (!allowedRoles) {
        return {
          ok: false,
          status: 409,
          error: `Action "${action}" is not allowed when status is ${fromStatus.replace(/_/g, " ")}.`,
        };
      }
      if (!allowedRoles.includes(actorRole)) {
        return {
          ok: false,
          status: 403,
          error: `Your role (${actorRole}) cannot perform "${action}" on this application.`,
        };
      }

      const trimmedRemarks = remarks?.trim() ?? "";
      if ((action === "return" || action === "reject") && !trimmedRemarks) {
        return {
          ok: false,
          status: 400,
          error: action === "return"
            ? "Provide correction remarks before returning an application."
            : "Provide a recorded reason before rejecting an application.",
        };
      }

      // APP-03: Block final verification while ANY mandatory document is missing/expired/invalid.
      let missingDocs: string[] = (row.missing_doc_codes as string[]) ?? [];
      const report = await schemeStore.evaluateForStudent(String(row.erp_student_id), String(row.academic_year));
      const scheme = report?.schemes.find((s) => s.schemeCode === String(row.scheme_code));
      if (scheme) {
        missingDocs = scheme.missingDocuments.map((d) => d.docCode);
      }

      if (action === "verify" && missingDocs.length > 0) {
        return {
          ok: false,
          status: 409,
          error: `Cannot verify while mandatory document(s) are missing or unverified: ${missingDocs.join(", ")}.`,
        };
      }

      const toStatus = ACTION_TARGET[action];
      await query(
        `UPDATE scholardesk.scholarship_applications
         SET status = $2,
             latest_remark = CASE WHEN $3 <> '' THEN $3 ELSE latest_remark END,
             rejection_reason = CASE WHEN $2 = 'rejected' THEN $3 ELSE rejection_reason END,
             missing_doc_codes = $4,
             verified_by_subject = CASE WHEN $2 = 'verified' THEN $5 ELSE verified_by_subject END,
             verified_at = CASE WHEN $2 = 'verified' THEN now() ELSE verified_at END,
             approved_by_subject = CASE WHEN $2 = 'approved' THEN $5 ELSE approved_by_subject END,
             approved_at = CASE WHEN $2 = 'approved' THEN now() ELSE approved_at END,
             rejected_by_subject = CASE WHEN $2 = 'rejected' THEN $5 ELSE rejected_by_subject END,
             rejected_at = CASE WHEN $2 = 'rejected' THEN now() ELSE rejected_at END,
             updated_at = now()
         WHERE id = $1`,
        [row.id, toStatus, trimmedRemarks, missingDocs, actorSubject],
      );

      const auditAction =
        action === "start_review"
          ? "application.review_started"
          : action === "verify"
          ? "application.verified"
          : action === "approve"
          ? "application.approved"
          : action === "return"
          ? "application.returned_for_correction"
          : "application.rejected";

      await logEvent({
        applicationId: String(row.id),
        applicationCode,
        erpStudentId: String(row.erp_student_id),
        fromStatus,
        toStatus,
        actorSubject,
        actorRole,
        action: auditAction,
        remarks: trimmedRemarks || null,
      });

      const detail = await getFull(applicationCode, actorRole);
      return detail ? { ok: true, application: detail } : { ok: false, status: 404, error: "Application not found." };
    },

    async listAudit() {
      const rows = await query(
        `SELECT id::text, application_id::text, application_code, erp_student_id,
                actor_subject, actor_role, action, previous_status, next_status,
                remarks, created_at::text AS created_at
         FROM scholardesk.application_audit_log
         ORDER BY created_at DESC, id DESC
         LIMIT 100`,
        [],
      );
      return rows.map((r) => ({
        id: String(r.id),
        applicationId: r.application_id ? String(r.application_id) : null,
        applicationCode: r.application_code ? String(r.application_code) : null,
        erpStudentId: r.erp_student_id ? String(r.erp_student_id) : null,
        actorSubject: String(r.actor_subject),
        actorRole: String(r.actor_role),
        action: String(r.action),
        previousStatus: r.previous_status ? String(r.previous_status) : null,
        nextStatus: r.next_status ? String(r.next_status) : null,
        remarks: r.remarks ? String(r.remarks) : null,
        createdAt: String(r.created_at),
      }));
    },
  };
}
