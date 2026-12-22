import type { StudentRowError, ValidatedStudentInput } from "./import.ts";
import type { ErpAcademicRecord, ErpDocumentRecord, ErpProvider } from "./provider.ts";

export type StudentVerificationStatus = "pending" | "verified" | "flagged";

export interface StudentSummary {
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
  verificationStatus: StudentVerificationStatus;
  verifiedAt: string | null;
  documentCount: number;
  missingDocumentCount: number;
  source: string;
}

export interface StudentProfile extends StudentSummary {
  phone: string | null;
  dateOfBirth: string | null;
  gender: "girl" | "boy" | "other";
  admissionType: string;
  subCategory: string | null;
  incomeSource: string;
  verificationRemarks: string | null;
  verifiedBySubject: string | null;
  erpSyncedAt: string;
  academicRecords: ErpAcademicRecord[];
  documents: Array<ErpDocumentRecord & { source: string }>;
}

export interface ErpSyncLogEntry {
  id: string;
  mode: string;
  actorSubject: string;
  studentsSynced: number;
  documentsSynced: number;
  status: "ok" | "error";
  summary: string;
  createdAt: string;
}

export interface StudentStore {
  syncFromErp(provider: ErpProvider, actorSubject: string): Promise<ErpSyncLogEntry>;
  listStudents(filters?: { q?: string; department?: string; category?: string; status?: string }): Promise<{
    students: StudentSummary[];
    summary: { total: number; verified: number; pending: number; flagged: number };
  }>;
  getProfileById(erpStudentId: string): Promise<StudentProfile | null>;
  getProfileByAccount(issuer: string, subject: string): Promise<StudentProfile | null>;
  verifyStudent(params: {
    erpStudentId: string;
    actorSubject: string;
    status: StudentVerificationStatus;
    remarks: string;
  }): Promise<{ ok: true; profile: StudentProfile } | { ok: false; status: 400 | 404; error: string }>;
  linkAccount(params: {
    erpStudentId: string;
    issuer: string;
    accountSubject: string | null;
    accountEmail?: string | null;
  }): Promise<{ ok: true; profile: StudentProfile } | { ok: false; status: 404 | 409; error: string }>;
  upsertStudent(params: {
    student: ValidatedStudentInput;
    actorSubject: string;
    issuer: string;
    source: "manual-entry" | "college-csv";
    accountEmail?: string | null;
  }): Promise<{ ok: true; profile: StudentProfile; linked: boolean } | { ok: false; status: 404 | 409; error: string }>;
  importStudents(params: {
    rows: ValidatedStudentInput[];
    parseErrors: StudentRowError[];
    actorSubject: string;
    issuer: string;
    dryRun: boolean;
    autoLinkByEmail: boolean;
  }): Promise<{
    dryRun: boolean;
    validCount: number;
    importedCount: number;
    linkedCount: number;
    errorCount: number;
    errors: StudentRowError[];
    preview: Array<{
      erpStudentId: string;
      fullName: string;
      admissionNumber: string;
      category: string;
      familyIncome: number;
      yearOfStudy: string;
      department: string;
      email: string | null;
    }>;
    syncLog?: ErpSyncLogEntry;
  }>;
  addAcademicRecord(params: {
    erpStudentId: string;
    record: ErpAcademicRecord;
  }): Promise<{ ok: true; profile: StudentProfile } | { ok: false; status: 400 | 404; error: string }>;
  addDocumentMetadata(params: {
    erpStudentId: string;
    doc: ErpDocumentRecord;
    actorSubject: string;
    source: string;
  }): Promise<{ ok: true; profile: StudentProfile } | { ok: false; status: 400 | 404; error: string }>;
  listSyncLogs(): Promise<ErpSyncLogEntry[]>;
}

export function isVerificationStatus(value: unknown): value is StudentVerificationStatus {
  return value === "pending" || value === "verified" || value === "flagged";
}

export function postgresStudentStore(
  query: (text: string, values: unknown[]) => Promise<Record<string, unknown>[]>,
): StudentStore {
  async function loadDetails(row: Record<string, unknown>): Promise<StudentProfile> {
    const id = String(row.erp_student_id);
    const [acadRows, docRows] = await Promise.all([
      query(
        `SELECT academic_year, semester, exam_name, percentage::float8 AS percentage, result_status
         FROM scholardesk.student_academic_records
         WHERE erp_student_id = $1
         ORDER BY academic_year DESC, semester DESC`,
        [id],
      ),
      query(
        `SELECT doc_code, title, doc_type, academic_year, source, permanent, locked,
                verification_status, certificate_number, issued_date::text AS issued_date,
                valid_until::text AS valid_until, storage_ref
         FROM scholardesk.student_erp_documents
         WHERE erp_student_id = $1
         ORDER BY permanent DESC, academic_year DESC, title ASC`,
        [id],
      ),
    ]);

    const documents = docRows.map((d) => ({
      docCode: String(d.doc_code),
      title: String(d.title),
      docType: d.doc_type as ErpDocumentRecord["docType"],
      academicYear: String(d.academic_year),
      source: String(d.source),
      permanent: Boolean(d.permanent),
      locked: Boolean(d.locked),
      verificationStatus: d.verification_status as ErpDocumentRecord["verificationStatus"],
      certificateNumber: d.certificate_number ? String(d.certificate_number) : null,
      issuedDate: d.issued_date ? String(d.issued_date) : null,
      validUntil: d.valid_until ? String(d.valid_until) : null,
      storageRef: d.storage_ref ? String(d.storage_ref) : null,
    }));

    return {
      erpStudentId: id,
      fullName: String(row.full_name),
      email: row.email ? String(row.email) : null,
      phone: row.phone ? String(row.phone) : null,
      dateOfBirth: row.date_of_birth ? String(row.date_of_birth) : null,
      gender: row.gender as StudentProfile["gender"],
      admissionNumber: String(row.admission_number),
      admissionYear: Number(row.admission_year),
      admissionType: String(row.admission_type),
      course: String(row.course),
      department: String(row.department),
      academicYear: String(row.academic_year),
      yearOfStudy: row.year_of_study as StudentProfile["yearOfStudy"],
      category: String(row.category),
      subCategory: row.sub_category ? String(row.sub_category) : null,
      familyIncome: Number(row.family_income),
      incomeSource: String(row.income_source),
      accountSubject: row.account_subject ? String(row.account_subject) : null,
      verificationStatus: row.verification_status as StudentVerificationStatus,
      verificationRemarks: row.verification_remarks ? String(row.verification_remarks) : null,
      verifiedBySubject: row.verified_by_subject ? String(row.verified_by_subject) : null,
      verifiedAt: row.verified_at ? String(row.verified_at) : null,
      erpSyncedAt: String(row.erp_synced_at),
      source: String(row.source),
      documentCount: documents.length,
      missingDocumentCount: documents.filter((d) => d.verificationStatus === "missing" || d.verificationStatus === "expired").length,
      academicRecords: acadRows.map((r) => ({
        academicYear: String(r.academic_year),
        semester: String(r.semester),
        examName: String(r.exam_name),
        percentage: r.percentage === null || r.percentage === undefined ? null : Number(r.percentage),
        resultStatus: String(r.result_status),
      })),
      documents,
    };
  }

  return {
    async syncFromErp(provider, actorSubject) {
      const records = await provider.fetchStudents();
      let docsCount = 0;

      for (const s of records) {
        await query(
          `INSERT INTO scholardesk.students (
             erp_student_id, full_name, email, phone, date_of_birth, gender,
             admission_number, admission_year, admission_type, course, department,
             academic_year, year_of_study, category, sub_category, family_income,
             income_source, source, erp_synced_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6,
             $7, $8, $9, $10, $11,
             $12, $13, $14, $15, $16,
             $17, $18, now(), now()
           )
           ON CONFLICT (erp_student_id) DO UPDATE SET
             full_name = excluded.full_name,
             email = excluded.email,
             phone = excluded.phone,
             date_of_birth = excluded.date_of_birth,
             gender = excluded.gender,
             admission_number = excluded.admission_number,
             admission_year = excluded.admission_year,
             admission_type = excluded.admission_type,
             course = excluded.course,
             department = excluded.department,
             academic_year = excluded.academic_year,
             year_of_study = excluded.year_of_study,
             category = excluded.category,
             sub_category = excluded.sub_category,
             family_income = excluded.family_income,
             income_source = excluded.income_source,
             source = excluded.source,
             erp_synced_at = now(),
             updated_at = now()`,
          [
            s.erpStudentId, s.fullName, s.email, s.phone, s.dateOfBirth, s.gender,
            s.admissionNumber, s.admissionYear, s.admissionType, s.course, s.department,
            s.academicYear, s.yearOfStudy, s.category, s.subCategory, s.familyIncome,
            s.incomeSource, provider.mode,
          ],
        );

        for (const acad of s.academicRecords) {
          await query(
            `INSERT INTO scholardesk.student_academic_records (
               erp_student_id, academic_year, semester, exam_name, percentage, result_status
             ) VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (erp_student_id, academic_year, semester) DO UPDATE SET
               exam_name = excluded.exam_name,
               percentage = excluded.percentage,
               result_status = excluded.result_status`,
            [s.erpStudentId, acad.academicYear, acad.semester, acad.examName, acad.percentage, acad.resultStatus],
          );
        }

        for (const doc of s.documents) {
          await query(
            `INSERT INTO scholardesk.student_erp_documents (
               erp_student_id, doc_code, title, doc_type, academic_year, source,
               permanent, locked, verification_status, certificate_number,
               issued_date, valid_until, storage_ref, updated_at
             ) VALUES ($1, $2, $3, $4, $5, 'erp', $6, $7, $8, $9, $10, $11, $12, now())
             ON CONFLICT (erp_student_id, doc_code, academic_year) DO UPDATE SET
               title = excluded.title,
               doc_type = excluded.doc_type,
               permanent = excluded.permanent,
               locked = excluded.locked,
               verification_status = excluded.verification_status,
               certificate_number = excluded.certificate_number,
               issued_date = excluded.issued_date,
               valid_until = excluded.valid_until,
               storage_ref = excluded.storage_ref,
               updated_at = now()`,
            [
              s.erpStudentId, doc.docCode, doc.title, doc.docType, doc.academicYear,
              doc.permanent, doc.locked, doc.verificationStatus, doc.certificateNumber,
              doc.issuedDate, doc.validUntil, doc.storageRef,
            ],
          );
          docsCount++;
        }
      }

      const [log] = await query(
        `INSERT INTO scholardesk.erp_sync_log (
           mode, actor_subject, students_synced, documents_synced, status, summary
         ) VALUES ($1, $2, $3, $4, 'ok', $5)
         RETURNING id::text, mode, actor_subject, students_synced, documents_synced, status, summary, created_at::text AS created_at`,
        [
          provider.mode,
          actorSubject,
          records.length,
          docsCount,
          `Synced ${records.length} student records and ${docsCount} ERP document entries (${provider.mode}).`,
        ],
      );
      return {
        id: String(log.id),
        mode: String(log.mode),
        actorSubject: String(log.actor_subject),
        studentsSynced: Number(log.students_synced),
        documentsSynced: Number(log.documents_synced),
        status: "ok",
        summary: String(log.summary),
        createdAt: String(log.created_at),
      };
    },

    async listStudents(filters = {}) {
      const rows = await query(
        `SELECT s.*,
                (SELECT count(*)::int FROM scholardesk.student_erp_documents d WHERE d.erp_student_id = s.erp_student_id) AS doc_count,
                (SELECT count(*)::int FROM scholardesk.student_erp_documents d WHERE d.erp_student_id = s.erp_student_id AND d.verification_status IN ('missing', 'expired')) AS missing_count
         FROM scholardesk.students s
         ORDER BY s.erp_student_id ASC`,
        [],
      );

      const all: StudentSummary[] = rows.map((row) => ({
        erpStudentId: String(row.erp_student_id),
        fullName: String(row.full_name),
        email: row.email ? String(row.email) : null,
        admissionNumber: String(row.admission_number),
        admissionYear: Number(row.admission_year),
        course: String(row.course),
        department: String(row.department),
        academicYear: String(row.academic_year),
        yearOfStudy: row.year_of_study as StudentSummary["yearOfStudy"],
        category: String(row.category),
        familyIncome: Number(row.family_income),
        accountSubject: row.account_subject ? String(row.account_subject) : null,
        verificationStatus: row.verification_status as StudentVerificationStatus,
        verifiedAt: row.verified_at ? String(row.verified_at) : null,
        documentCount: Number(row.doc_count ?? 0),
        missingDocumentCount: Number(row.missing_count ?? 0),
        source: String(row.source),
      }));

      const summary = {
        total: all.length,
        verified: all.filter((s) => s.verificationStatus === "verified").length,
        pending: all.filter((s) => s.verificationStatus === "pending").length,
        flagged: all.filter((s) => s.verificationStatus === "flagged").length,
      };

      const q = filters.q?.trim().toLowerCase() ?? "";
      const dept = filters.department?.trim() ?? "";
      const cat = filters.category?.trim() ?? "";
      const status = filters.status?.trim() ?? "";

      const students = all.filter((s) => {
        if (dept && s.department !== dept) return false;
        if (cat && s.category !== cat) return false;
        if (status && s.verificationStatus !== status) return false;
        if (!q) return true;
        return (
          s.erpStudentId.toLowerCase().includes(q) ||
          s.fullName.toLowerCase().includes(q) ||
          s.admissionNumber.toLowerCase().includes(q) ||
          (s.email?.toLowerCase().includes(q) ?? false)
        );
      });

      return { students, summary };
    },

    async getProfileById(erpStudentId) {
      const [row] = await query(
        "SELECT * FROM scholardesk.students WHERE erp_student_id = $1",
        [erpStudentId],
      );
      return row ? loadDetails(row) : null;
    },

    async getProfileByAccount(issuer, subject) {
      const [row] = await query(
        "SELECT * FROM scholardesk.students WHERE issuer = $1 AND account_subject = $2",
        [issuer, subject],
      );
      return row ? loadDetails(row) : null;
    },

    async verifyStudent({ erpStudentId, actorSubject, status, remarks }) {
      const trimmed = remarks.trim();
      if (status === "flagged" && !trimmed) {
        return { ok: false, status: 400, error: "Enter a remark when flagging student details." };
      }
      const [row] = await query(
        `UPDATE scholardesk.students
         SET verification_status = $2,
             verification_remarks = $3,
             verified_by_subject = $4,
             verified_at = now(),
             updated_at = now()
         WHERE erp_student_id = $1
         RETURNING *`,
        [erpStudentId, status, trimmed || null, actorSubject],
      );
      if (!row) return { ok: false, status: 404, error: "Student record not found." };
      return { ok: true, profile: await loadDetails(row) };
    },

    async linkAccount({ erpStudentId, issuer, accountSubject, accountEmail }) {
      let resolvedSubject = accountSubject?.trim() || null;
      if (!resolvedSubject && accountEmail?.trim()) {
        const [matched] = await query(
          `SELECT id::text AS subject FROM neon_auth."user" WHERE lower(email) = lower($1) LIMIT 1`,
          [accountEmail.trim()],
        );
        if (!matched) {
          return { ok: false, status: 404, error: `No signed-in Neon Auth user found with email "${accountEmail.trim()}".` };
        }
        resolvedSubject = String(matched.subject);
      }

      if (resolvedSubject) {
        const [existing] = await query(
          "SELECT erp_student_id FROM scholardesk.students WHERE issuer = $1 AND account_subject = $2 AND erp_student_id <> $3",
          [issuer, resolvedSubject, erpStudentId],
        );
        if (existing) {
          return { ok: false, status: 409, error: `That account is already linked to ${existing.erp_student_id}.` };
        }
      }
      const [row] = await query(
        `UPDATE scholardesk.students
         SET issuer = $2,
             account_subject = $3,
             updated_at = now()
         WHERE erp_student_id = $1
         RETURNING *`,
        [erpStudentId, resolvedSubject ? issuer : null, resolvedSubject],
      );
      if (!row) return { ok: false, status: 404, error: "Student record not found." };
      return { ok: true, profile: await loadDetails(row) };
    },

    async upsertStudent({ student: s, actorSubject, issuer, source, accountEmail }) {
      const [admConflict] = await query(
        "SELECT erp_student_id FROM scholardesk.students WHERE lower(admission_number) = lower($1) AND erp_student_id <> $2",
        [s.admissionNumber, s.erpStudentId],
      );
      if (admConflict) {
        return {
          ok: false,
          status: 409,
          error: `Admission number "${s.admissionNumber}" is already assigned to ${admConflict.erp_student_id}.`,
        };
      }

      let linkSubject: string | null = null;
      if (accountEmail?.trim()) {
        const [matched] = await query(
          `SELECT id::text AS subject FROM neon_auth."user" WHERE lower(email) = lower($1) LIMIT 1`,
          [accountEmail.trim()],
        );
        if (!matched) {
          return { ok: false, status: 404, error: `No signed-in Neon Auth user found with email "${accountEmail.trim()}".` };
        }
        linkSubject = String(matched.subject);
        const [existing] = await query(
          "SELECT erp_student_id FROM scholardesk.students WHERE issuer = $1 AND account_subject = $2 AND erp_student_id <> $3",
          [issuer, linkSubject, s.erpStudentId],
        );
        if (existing) {
          return { ok: false, status: 409, error: `That account is already linked to ${existing.erp_student_id}.` };
        }
      }

      const [row] = await query(
        `INSERT INTO scholardesk.students (
           erp_student_id, full_name, email, phone, date_of_birth, gender,
           admission_number, admission_year, admission_type, course, department,
           academic_year, year_of_study, category, sub_category, family_income,
           income_source, source, issuer, account_subject, erp_synced_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6,
           $7, $8, $9, $10, $11,
           $12, $13, $14, $15, $16,
           $17, $18, $19, $20, now(), now()
         )
         ON CONFLICT (erp_student_id) DO UPDATE SET
           full_name = excluded.full_name,
           email = excluded.email,
           phone = excluded.phone,
           date_of_birth = excluded.date_of_birth,
           gender = excluded.gender,
           admission_number = excluded.admission_number,
           admission_year = excluded.admission_year,
           admission_type = excluded.admission_type,
           course = excluded.course,
           department = excluded.department,
           academic_year = excluded.academic_year,
           year_of_study = excluded.year_of_study,
           category = excluded.category,
           sub_category = excluded.sub_category,
           family_income = excluded.family_income,
           income_source = excluded.income_source,
           source = excluded.source,
           issuer = COALESCE(excluded.issuer, scholardesk.students.issuer),
           account_subject = COALESCE(excluded.account_subject, scholardesk.students.account_subject),
           updated_at = now()
         RETURNING *`,
        [
          s.erpStudentId, s.fullName, s.email, s.phone, s.dateOfBirth, s.gender,
          s.admissionNumber, s.admissionYear, s.admissionType, s.course, s.department,
          s.academicYear, s.yearOfStudy, s.category, s.subCategory, s.familyIncome,
          s.incomeSource, source, linkSubject ? issuer : null, linkSubject,
        ],
      );

      for (const acad of s.academicRecords) {
        await query(
          `INSERT INTO scholardesk.student_academic_records (
             erp_student_id, academic_year, semester, exam_name, percentage, result_status
           ) VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (erp_student_id, academic_year, semester) DO UPDATE SET
             exam_name = excluded.exam_name,
             percentage = excluded.percentage,
             result_status = excluded.result_status`,
          [s.erpStudentId, acad.academicYear, acad.semester, acad.examName, acad.percentage, acad.resultStatus],
        );
      }

      for (const doc of s.documents) {
        await query(
          `INSERT INTO scholardesk.student_erp_documents (
             erp_student_id, doc_code, title, doc_type, academic_year, source,
             permanent, locked, verification_status, certificate_number,
             issued_date, valid_until, storage_ref, updated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now())
           ON CONFLICT (erp_student_id, doc_code, academic_year) DO UPDATE SET
             title = excluded.title,
             doc_type = excluded.doc_type,
             permanent = excluded.permanent,
             locked = excluded.locked,
             verification_status = excluded.verification_status,
             certificate_number = excluded.certificate_number,
             issued_date = excluded.issued_date,
             valid_until = excluded.valid_until,
             updated_at = now()`,
          [
            s.erpStudentId, doc.docCode, doc.title, doc.docType, doc.academicYear, source,
            doc.permanent, doc.locked, doc.verificationStatus, doc.certificateNumber,
            doc.issuedDate, doc.validUntil, doc.storageRef,
          ],
        );
      }

      if (source === "manual-entry") {
        await query(
          `INSERT INTO scholardesk.erp_sync_log (
             mode, actor_subject, students_synced, documents_synced, status, summary
           ) VALUES ('manual-entry', $1, 1, 0, 'ok', $2)`,
          [actorSubject, `Saved student ${s.erpStudentId} (${s.fullName}) via manual entry${linkSubject ? " and linked account" : ""}.`],
        );
      }

      return { ok: true, profile: await loadDetails(row), linked: Boolean(linkSubject) };
    },

    async importStudents({ rows, parseErrors, actorSubject, issuer, dryRun, autoLinkByEmail }) {
      const errors: StudentRowError[] = [...parseErrors];
      const accepted: ValidatedStudentInput[] = [];

      for (const row of rows) {
        const [admConflict] = await query(
          "SELECT erp_student_id FROM scholardesk.students WHERE lower(admission_number) = lower($1) AND erp_student_id <> $2",
          [row.admissionNumber, row.erpStudentId],
        );
        if (admConflict) {
          errors.push({
            row: 0,
            erpStudentId: row.erpStudentId,
            error: `Admission number "${row.admissionNumber}" already belongs to ${admConflict.erp_student_id}.`,
          });
          continue;
        }
        accepted.push(row);
      }

      const preview = accepted.slice(0, 50).map((s) => ({
        erpStudentId: s.erpStudentId,
        fullName: s.fullName,
        admissionNumber: s.admissionNumber,
        category: s.category,
        familyIncome: s.familyIncome,
        yearOfStudy: s.yearOfStudy,
        department: s.department,
        email: s.email,
      }));

      if (dryRun) {
        return {
          dryRun: true,
          validCount: accepted.length,
          importedCount: 0,
          linkedCount: 0,
          errorCount: errors.length,
          errors,
          preview,
        };
      }

      let importedCount = 0;
      let linkedCount = 0;
      for (const s of accepted) {
        const result = await this.upsertStudent({
          student: s,
          actorSubject,
          issuer,
          source: "college-csv",
          accountEmail: autoLinkByEmail ? s.email : null,
        });
        if (!result.ok) {
          // If email had no matching auth user during auto-link, still save the student unlinked.
          if (result.status === 404 && autoLinkByEmail) {
            const retry = await this.upsertStudent({
              student: s,
              actorSubject,
              issuer,
              source: "college-csv",
            });
            if (retry.ok) {
              importedCount++;
              continue;
            }
          }
          errors.push({ row: 0, erpStudentId: s.erpStudentId, error: result.error });
          continue;
        }
        importedCount++;
        if (result.linked) linkedCount++;
      }

      const [log] = await query(
        `INSERT INTO scholardesk.erp_sync_log (
           mode, actor_subject, students_synced, documents_synced, status, summary
         ) VALUES ('college-csv', $1, $2, 0, 'ok', $3)
         RETURNING id::text, mode, actor_subject, students_synced, documents_synced, status, summary, created_at::text AS created_at`,
        [
          actorSubject,
          importedCount,
          `Imported ${importedCount} student record(s) from CSV${linkedCount > 0 ? ` (${linkedCount} linked by email)` : ""}${errors.length > 0 ? `; ${errors.length} skipped/error(s)` : ""}.`,
        ],
      );

      return {
        dryRun: false,
        validCount: accepted.length,
        importedCount,
        linkedCount,
        errorCount: errors.length,
        errors,
        preview,
        syncLog: {
          id: String(log.id),
          mode: String(log.mode),
          actorSubject: String(log.actor_subject),
          studentsSynced: Number(log.students_synced),
          documentsSynced: Number(log.documents_synced),
          status: "ok",
          summary: String(log.summary),
          createdAt: String(log.created_at),
        },
      };
    },

    async addAcademicRecord({ erpStudentId, record }) {
      const [exists] = await query("SELECT * FROM scholardesk.students WHERE erp_student_id = $1", [erpStudentId]);
      if (!exists) return { ok: false, status: 404, error: "Student record not found." };
      if (!record.academicYear || !record.semester || !record.examName) {
        return { ok: false, status: 400, error: "academicYear, semester, and examName are required." };
      }
      if (record.percentage !== null && (!Number.isFinite(record.percentage) || record.percentage < 0 || record.percentage > 100)) {
        return { ok: false, status: 400, error: "Percentage must be between 0 and 100." };
      }
      await query(
        `INSERT INTO scholardesk.student_academic_records (
           erp_student_id, academic_year, semester, exam_name, percentage, result_status
         ) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (erp_student_id, academic_year, semester) DO UPDATE SET
           exam_name = excluded.exam_name,
           percentage = excluded.percentage,
           result_status = excluded.result_status`,
        [erpStudentId, record.academicYear, record.semester, record.examName, record.percentage, record.resultStatus || "Pass"],
      );
      return { ok: true, profile: await loadDetails(exists) };
    },

    async addDocumentMetadata({ erpStudentId, doc, actorSubject, source }) {
      const [exists] = await query("SELECT * FROM scholardesk.students WHERE erp_student_id = $1", [erpStudentId]);
      if (!exists) return { ok: false, status: 404, error: "Student record not found." };
      if (!doc.docCode || !doc.title || !doc.academicYear) {
        return { ok: false, status: 400, error: "docCode, title, and academicYear are required." };
      }
      await query(
        `INSERT INTO scholardesk.student_erp_documents (
           erp_student_id, doc_code, title, doc_type, academic_year, source,
           permanent, locked, verification_status, certificate_number,
           issued_date, valid_until, storage_ref, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now())
         ON CONFLICT (erp_student_id, doc_code, academic_year) DO UPDATE SET
           title = excluded.title,
           doc_type = excluded.doc_type,
           permanent = excluded.permanent,
           locked = excluded.locked,
           verification_status = excluded.verification_status,
           certificate_number = excluded.certificate_number,
           issued_date = excluded.issued_date,
           valid_until = excluded.valid_until,
           updated_at = now()`,
        [
          erpStudentId, doc.docCode.toUpperCase(), doc.title, doc.docType, doc.academicYear, source,
          doc.permanent, doc.locked, doc.verificationStatus, doc.certificateNumber,
          doc.issuedDate, doc.validUntil, doc.storageRef,
        ],
      );
      await query(
        `INSERT INTO scholardesk.erp_sync_log (
           mode, actor_subject, students_synced, documents_synced, status, summary
         ) VALUES ($1, $2, 0, 1, 'ok', $3)`,
        [source, actorSubject, `Recorded document ${doc.docCode} (${doc.verificationStatus}) for ${erpStudentId}.`],
      );
      return { ok: true, profile: await loadDetails(exists) };
    },

    async listSyncLogs() {
      const rows = await query(
        `SELECT id::text, mode, actor_subject, students_synced, documents_synced, status, summary, created_at::text AS created_at
         FROM scholardesk.erp_sync_log
         ORDER BY created_at DESC, id DESC
         LIMIT 20`,
        [],
      );
      return rows.map((r) => ({
        id: String(r.id),
        mode: String(r.mode),
        actorSubject: String(r.actor_subject),
        studentsSynced: Number(r.students_synced),
        documentsSynced: Number(r.documents_synced),
        status: r.status === "error" ? "error" : "ok",
        summary: String(r.summary),
        createdAt: String(r.created_at),
      }));
    },
  };
}
