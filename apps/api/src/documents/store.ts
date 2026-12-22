import type { Role } from "../foundation.ts";
import type { DocumentStorage } from "./b2.ts";

export const MAX_PDF_BYTES = 256 * 1024; // 262,144 bytes (CONF-09 pending confirmation)

export type DocVerificationStatus = "pending_review" | "verified" | "returned" | "invalid" | "expired" | "missing" | "pending";

export interface ChecklistDocument {
  docCode: string;
  title: string;
  group: "common" | "category" | "renewal" | "academic" | "conditional";
  permanent: boolean;
  locked: boolean;
  mandatory: boolean;
  academicYear: string;
  source: "erp" | "upload" | "none";
  status: DocVerificationStatus;
  expired: boolean;
  certificateNumber: string | null;
  issuedDate: string | null;
  validUntil: string | null;
  remarks: string | null;
  previewUrl: string | null;
  uploadId: string | null;
  version: number | null;
  fileName: string | null;
  sizeBytes: number | null;
  uploadedAt: string | null;
}

export interface DocumentHistoryItem {
  uploadId: string;
  docCode: string;
  title: string;
  academicYear: string;
  version: number;
  isCurrent: boolean;
  fileName: string;
  sizeBytes: number;
  certificateNumber: string | null;
  validUntil: string | null;
  verificationStatus: string;
  verificationRemarks: string | null;
  uploadedAt: string;
  previewUrl: string;
}

export interface DocumentAuditItem {
  id: string;
  docCode: string;
  uploadId: string | null;
  actorSubject: string;
  actorRole: string;
  action: string;
  remarks: string | null;
  createdAt: string;
}

export interface DocumentChecklistResponse {
  erpStudentId: string;
  academicYear: string;
  uploadRules: {
    format: "PDF";
    maxSizeBytes: number;
    originalOnly: true;
    noPhotocopies: true;
  };
  summary: {
    mandatoryTotal: number;
    mandatoryReady: number;
    missingCount: number;
    expiredCount: number;
    returnedCount: number;
  };
  documents: ChecklistDocument[];
  history: DocumentHistoryItem[];
  audit: DocumentAuditItem[];
}

function isPastDate(dateStr: string | null | undefined): boolean {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  return dateStr < new Date().toISOString().slice(0, 10);
}

function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  // "%PDF-" = [0x25, 0x50, 0x44, 0x46, 0x2D]
  return (
    bytes.byteLength >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "document.pdf";
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "document.pdf";
}

export interface DocumentStore {
  getChecklist(erpStudentId: string, academicYear?: string): Promise<DocumentChecklistResponse | null>;
  uploadDocument(params: {
    erpStudentId: string;
    docCode: string;
    academicYear: string;
    actorSubject: string;
    actorRole: Role;
    fileName: string;
    mimeType: string;
    bytes: Uint8Array;
    originalScanConfirmed: boolean;
    certificateNumber?: string | null;
    issuedDate?: string | null;
    validUntil?: string | null;
    storage: DocumentStorage;
  }): Promise<{ ok: true; checklist: DocumentChecklistResponse; uploadId: string } | { ok: false; status: 400 | 404 | 409; error: string }>;
  verifyDocument(params: {
    uploadId: string;
    actorSubject: string;
    actorRole: Role;
    status: "verified" | "returned" | "invalid";
    remarks: string;
  }): Promise<{ ok: true; upload: Record<string, unknown> } | { ok: false; status: 400 | 404; error: string }>;
  unlockPermanentDocument(params: {
    erpStudentId: string;
    docCode: string;
    actorSubject: string;
    actorRole: Role;
    reason: string;
  }): Promise<{ ok: true } | { ok: false; status: 400 | 404; error: string }>;
  getPreviewTarget(source: "upload" | "erp", id: string): Promise<{
    erpStudentId: string;
    fileName: string;
    storageKey: string | null;
    storageRef: string | null;
  } | null>;
}

export function postgresDocumentStore(
  query: (text: string, values: unknown[]) => Promise<Record<string, unknown>[]>,
): DocumentStore {
  async function getChecklist(erpStudentId: string, requestedYear?: string): Promise<DocumentChecklistResponse | null> {
    const [student] = await query(
      "SELECT erp_student_id, category, academic_year, year_of_study FROM scholardesk.students WHERE erp_student_id = $1",
      [erpStudentId],
    );
    if (!student) return null;
    const academicYear = requestedYear?.trim() || String(student.academic_year);
    const category = String(student.category);

    const [masterRows, erpDocs, uploadRows, auditRows] = await Promise.all([
      query(
        `SELECT doc_code, title, doc_group, permanent, mandatory, applicable_categories
         FROM scholardesk.document_master
         ORDER BY CASE doc_group WHEN 'renewal' THEN 0 WHEN 'category' THEN 1 WHEN 'common' THEN 2 WHEN 'academic' THEN 3 ELSE 4 END, title ASC`,
        [],
      ),
      query(
        `SELECT id::text, doc_code, title, doc_type, academic_year, permanent, locked, verification_status,
                certificate_number, issued_date::text AS issued_date, valid_until::text AS valid_until, storage_ref
         FROM scholardesk.student_erp_documents
         WHERE erp_student_id = $1`,
        [erpStudentId],
      ),
      query(
        `SELECT id::text, doc_code, title, academic_year, version, is_current, file_name, size_bytes,
                certificate_number, issued_date::text AS issued_date, valid_until::text AS valid_until,
                verification_status, verification_remarks, uploaded_at::text AS uploaded_at
         FROM scholardesk.document_uploads
         WHERE erp_student_id = $1
         ORDER BY uploaded_at DESC, id DESC`,
        [erpStudentId],
      ),
      query(
        `SELECT id::text, doc_code, upload_id::text, actor_subject, actor_role, action, remarks, created_at::text AS created_at
         FROM scholardesk.document_audit_log
         WHERE erp_student_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT 50`,
        [erpStudentId],
      ),
    ]);

    const erpByCode = new Map(erpDocs.map((d) => [String(d.doc_code), d]));
    const currentUploadByCode = new Map<string, Record<string, unknown>>();
    for (const u of uploadRows) {
      if (Boolean(u.is_current) && String(u.academic_year) === academicYear) {
        currentUploadByCode.set(String(u.doc_code), u);
      }
    }

    const applicableMaster = masterRows.filter((m) => {
      const cats = m.applicable_categories as string[] | null;
      if (cats && cats.length > 0 && !cats.includes(category)) return false;
      if (m.doc_group === "academic") return false;
      if (m.doc_group === "conditional") {
        return erpByCode.has(String(m.doc_code)) || currentUploadByCode.has(String(m.doc_code));
      }
      return true;
    });

    const documents: ChecklistDocument[] = applicableMaster.map((m) => {
      const code = String(m.doc_code);
      const upload = currentUploadByCode.get(code);
      const erp = erpByCode.get(code);

      if (upload) {
        const validUntil = upload.valid_until ? String(upload.valid_until) : null;
        const expired = isPastDate(validUntil);
        const rawStatus = String(upload.verification_status) as DocVerificationStatus;
        return {
          docCode: code,
          title: String(m.title),
          group: m.doc_group as ChecklistDocument["group"],
          permanent: Boolean(m.permanent),
          locked:
            !expired &&
            (Boolean(erp?.locked) || (Boolean(m.permanent) && rawStatus === "verified")),
          mandatory: Boolean(m.mandatory),
          academicYear,
          source: "upload",
          status: expired ? "expired" : rawStatus,
          expired,
          certificateNumber: upload.certificate_number ? String(upload.certificate_number) : null,
          issuedDate: upload.issued_date ? String(upload.issued_date) : null,
          validUntil,
          remarks: upload.verification_remarks ? String(upload.verification_remarks) : null,
          previewUrl: `/api/documents/upload/${upload.id}/preview`,
          uploadId: String(upload.id),
          version: Number(upload.version),
          fileName: String(upload.file_name),
          sizeBytes: Number(upload.size_bytes),
          uploadedAt: String(upload.uploaded_at),
        };
      }

      if (erp) {
        const validUntil = erp.valid_until ? String(erp.valid_until) : null;
        const expired = isPastDate(validUntil);
        const rawStatus = String(erp.verification_status) as DocVerificationStatus;
        return {
          docCode: code,
          title: String(m.title),
          group: m.doc_group as ChecklistDocument["group"],
          permanent: Boolean(erp.permanent),
          locked: Boolean(erp.locked) && !expired,
          mandatory: Boolean(m.mandatory),
          academicYear: String(erp.academic_year),
          source: "erp",
          status: expired ? "expired" : rawStatus,
          expired,
          certificateNumber: erp.certificate_number ? String(erp.certificate_number) : null,
          issuedDate: erp.issued_date ? String(erp.issued_date) : null,
          validUntil,
          remarks: expired ? "Certificate has expired and needs renewal." : null,
          previewUrl: erp.storage_ref ? `/api/documents/erp/${erp.id}/preview` : null,
          uploadId: null,
          version: null,
          fileName: null,
          sizeBytes: null,
          uploadedAt: null,
        };
      }

      return {
        docCode: code,
        title: String(m.title),
        group: m.doc_group as ChecklistDocument["group"],
        permanent: Boolean(m.permanent),
        locked: false,
        mandatory: Boolean(m.mandatory),
        academicYear,
        source: "none",
        status: "missing",
        expired: false,
        certificateNumber: null,
        issuedDate: null,
        validUntil: null,
        remarks: null,
        previewUrl: null,
        uploadId: null,
        version: null,
        fileName: null,
        sizeBytes: null,
        uploadedAt: null,
      };
    });

    const mandatory = documents.filter((d) => d.mandatory);
    const summary = {
      mandatoryTotal: mandatory.length,
      mandatoryReady: mandatory.filter((d) => !d.expired && (d.status === "verified" || d.status === "pending_review")).length,
      missingCount: mandatory.filter((d) => d.status === "missing").length,
      expiredCount: documents.filter((d) => d.expired || d.status === "expired").length,
      returnedCount: documents.filter((d) => d.status === "returned" || d.status === "invalid").length,
    };

    const history: DocumentHistoryItem[] = uploadRows.map((u) => ({
      uploadId: String(u.id),
      docCode: String(u.doc_code),
      title: String(u.title),
      academicYear: String(u.academic_year),
      version: Number(u.version),
      isCurrent: Boolean(u.is_current),
      fileName: String(u.file_name),
      sizeBytes: Number(u.size_bytes),
      certificateNumber: u.certificate_number ? String(u.certificate_number) : null,
      validUntil: u.valid_until ? String(u.valid_until) : null,
      verificationStatus: isPastDate(u.valid_until ? String(u.valid_until) : null) ? "expired" : String(u.verification_status),
      verificationRemarks: u.verification_remarks ? String(u.verification_remarks) : null,
      uploadedAt: String(u.uploaded_at),
      previewUrl: `/api/documents/upload/${u.id}/preview`,
    }));

    const audit: DocumentAuditItem[] = auditRows.map((a) => ({
      id: String(a.id),
      docCode: String(a.doc_code),
      uploadId: a.upload_id ? String(a.upload_id) : null,
      actorSubject: String(a.actor_subject),
      actorRole: String(a.actor_role),
      action: String(a.action),
      remarks: a.remarks ? String(a.remarks) : null,
      createdAt: String(a.created_at),
    }));

    return {
      erpStudentId,
      academicYear,
      uploadRules: {
        format: "PDF",
        maxSizeBytes: MAX_PDF_BYTES,
        originalOnly: true,
        noPhotocopies: true,
      },
      summary,
      documents,
      history,
      audit,
    };
  }

  return {
    getChecklist,

    async uploadDocument({
      erpStudentId, docCode, academicYear, actorSubject, actorRole,
      fileName, mimeType, bytes, originalScanConfirmed,
      certificateNumber, issuedDate, validUntil, storage,
    }) {
      const [master] = await query(
        "SELECT doc_code, title, permanent FROM scholardesk.document_master WHERE doc_code = $1",
        [docCode],
      );
      if (!master) {
        return { ok: false, status: 404, error: "Document code is not in the scholarship checklist." };
      }

      const safeName = sanitizeFileName(fileName);
      if (!safeName.toLowerCase().endsWith(".pdf")) {
        return { ok: false, status: 400, error: "Only PDF files are accepted." };
      }
      if (mimeType.trim().toLowerCase() !== "application/pdf") {
        return { ok: false, status: 400, error: "Document MIME type must be application/pdf." };
      }
      if (bytes.byteLength <= 0 || bytes.byteLength > MAX_PDF_BYTES) {
        return { ok: false, status: 400, error: "PDF file must be non-empty and at most 256 KB." };
      }
      if (!hasPdfMagicBytes(bytes)) {
        return { ok: false, status: 400, error: "File content is not a valid PDF document." };
      }
      if (!originalScanConfirmed) {
        return { ok: false, status: 400, error: "Confirm this is a separate scan of the original document (no photocopies)." };
      }

      // Check permanent lock (DOC-01): covers both ERP permanent docs and verified permanent uploads.
      const [erpDoc] = await query(
        "SELECT locked, valid_until::text AS valid_until FROM scholardesk.student_erp_documents WHERE erp_student_id = $1 AND doc_code = $2 ORDER BY academic_year DESC LIMIT 1",
        [erpStudentId, docCode],
      );
      if (erpDoc && Boolean(erpDoc.locked) && !isPastDate(erpDoc.valid_until ? String(erpDoc.valid_until) : null)) {
        return { ok: false, status: 409, error: "Verified permanent documents are locked and cannot be replaced during routine renewal." };
      }
      if (Boolean(master.permanent)) {
        const [verifiedPerm] = await query(
          `SELECT valid_until::text AS valid_until
           FROM scholardesk.document_uploads
           WHERE erp_student_id = $1 AND doc_code = $2 AND is_current = true AND verification_status = 'verified'
           ORDER BY uploaded_at DESC, id DESC LIMIT 1`,
          [erpStudentId, docCode],
        );
        if (verifiedPerm && !isPastDate(verifiedPerm.valid_until ? String(verifiedPerm.valid_until) : null)) {
          return { ok: false, status: 409, error: "Verified permanent documents are locked and cannot be replaced during routine renewal." };
        }
      }

      // Check duplicate file SHA-256 on current upload for the same student/doc/year.
      const digest = await sha256Hex(bytes);
      const [curr] = await query(
        `SELECT id, version, sha256_hex
         FROM scholardesk.document_uploads
         WHERE erp_student_id = $1 AND doc_code = $2 AND academic_year = $3 AND is_current = true
         LIMIT 1`,
        [erpStudentId, docCode, academicYear],
      );
      if (curr && String(curr.sha256_hex) === digest) {
        return { ok: false, status: 409, error: "This exact PDF file is already uploaded for the current academic year." };
      }

      const [maxVerRow] = await query(
        "SELECT COALESCE(MAX(version), 0)::int AS max_ver FROM scholardesk.document_uploads WHERE erp_student_id = $1 AND doc_code = $2 AND academic_year = $3",
        [erpStudentId, docCode, academicYear],
      );
      const nextVersion = Number(maxVerRow?.max_ver ?? 0) + 1;
      const storageKey = `students/${encodeURIComponent(erpStudentId)}/${academicYear}/${docCode}/v${nextVersion}-${digest.slice(0, 10)}.pdf`;

      await storage.putPdf(storageKey, bytes);

      await query(
        "UPDATE scholardesk.document_uploads SET is_current = false WHERE erp_student_id = $1 AND doc_code = $2 AND academic_year = $3 AND is_current = true",
        [erpStudentId, docCode, academicYear],
      );

      const rawIssued = issuedDate?.trim() ?? "";
      const rawValid = validUntil?.trim() ?? "";
      if (rawIssued && !/^\d{4}-\d{2}-\d{2}$/.test(rawIssued)) {
        return { ok: false, status: 400, error: "Issued date must use YYYY-MM-DD format." };
      }
      if (rawValid && !/^\d{4}-\d{2}-\d{2}$/.test(rawValid)) {
        return { ok: false, status: 400, error: "Valid until date must use YYYY-MM-DD format." };
      }
      const cleanCert = certificateNumber?.trim() || null;
      const cleanIssued = rawIssued || null;
      const cleanValid = rawValid || null;
      const expiredOnUpload = isPastDate(cleanValid);
      const initialStatus = expiredOnUpload ? "expired" : "pending_review";

      const [inserted] = await query(
        `INSERT INTO scholardesk.document_uploads (
           erp_student_id, doc_code, title, academic_year, version, is_current,
           file_name, content_type, size_bytes, sha256_hex, storage_key,
           certificate_number, issued_date, valid_until, original_scan_confirmed,
           verification_status, uploaded_by_subject
         ) VALUES (
           $1, $2, $3, $4, $5, true,
           $6, 'application/pdf', $7, $8, $9,
           $10, $11, $12, true,
           $13, $14
         )
         RETURNING id::text`,
        [
          erpStudentId, docCode, String(master.title), academicYear, nextVersion,
          safeName, bytes.byteLength, digest, storageKey,
          cleanCert, cleanIssued, cleanValid,
          initialStatus, actorSubject,
        ],
      );
      const uploadId = String(inserted.id);

      // Keep dedicated annual income certificate record in sync (DATA-09 / DOC-04).
      if (docCode === "INCOME_CERT_2026" || docCode.startsWith("INCOME_CERT")) {
        await query(
          `INSERT INTO scholardesk.income_certificate_records (
             erp_student_id, academic_year, upload_id, certificate_number, valid_until, verification_status, uploaded_at
           ) VALUES ($1, $2, $3, $4, $5, $6, now())
           ON CONFLICT (erp_student_id, academic_year) DO UPDATE SET
             upload_id = excluded.upload_id,
             certificate_number = excluded.certificate_number,
             valid_until = excluded.valid_until,
             verification_status = excluded.verification_status,
             uploaded_at = now()`,
          [erpStudentId, academicYear, Number(uploadId), cleanCert, cleanValid, initialStatus],
        );
      }

      await query(
        `INSERT INTO scholardesk.document_audit_log (
           erp_student_id, doc_code, upload_id, actor_subject, actor_role, action, remarks
         ) VALUES ($1, $2, $3, $4, $5, 'document.uploaded', $6)`,
        [
          erpStudentId, docCode, Number(uploadId), actorSubject, actorRole,
          `v${nextVersion} ${safeName} (${bytes.byteLength} bytes)${cleanCert ? ` · Cert ${cleanCert}` : ""}`,
        ],
      );

      const checklist = (await getChecklist(erpStudentId, academicYear))!;
      return { ok: true, checklist, uploadId };
    },

    async verifyDocument({ uploadId, actorSubject, actorRole, status, remarks }) {
      const trimmed = remarks.trim();
      if ((status === "returned" || status === "invalid") && !trimmed) {
        return { ok: false, status: 400, error: `A remark is required when marking a document as ${status}.` };
      }
      const [row] = await query(
        `UPDATE scholardesk.document_uploads
         SET verification_status = $2,
             verification_remarks = $3,
             verified_by_subject = $4,
             verified_at = now()
         WHERE id = $1
         RETURNING id::text, erp_student_id, doc_code, academic_year, verification_status, verification_remarks, verified_at::text AS verified_at`,
        [Number(uploadId), status, trimmed || null, actorSubject],
      );
      if (!row) return { ok: false, status: 404, error: "Uploaded document not found." };

      if (String(row.doc_code).startsWith("INCOME_CERT")) {
        await query(
          "UPDATE scholardesk.income_certificate_records SET verification_status = $3 WHERE erp_student_id = $1 AND academic_year = $2",
          [String(row.erp_student_id), String(row.academic_year), status],
        );
      }

      await query(
        `INSERT INTO scholardesk.document_audit_log (
           erp_student_id, doc_code, upload_id, actor_subject, actor_role, action, remarks
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          String(row.erp_student_id),
          String(row.doc_code),
          Number(uploadId),
          actorSubject,
          actorRole,
          `document.${status}`,
          trimmed || `Marked ${status}.`,
        ],
      );

      return { ok: true, upload: row };
    },

    async unlockPermanentDocument({ erpStudentId, docCode, actorSubject, actorRole, reason }) {
      const trimmed = reason.trim();
      if (!trimmed) {
        return { ok: false, status: 400, error: "A written reason is required to unlock a permanent document (DOC-02)." };
      }
      const [erpRow] = await query(
        `UPDATE scholardesk.student_erp_documents
         SET locked = false, updated_at = now()
         WHERE erp_student_id = $1 AND doc_code = $2
         RETURNING id::text`,
        [erpStudentId, docCode],
      );
      let unlockedUploadId: number | null = null;
      if (!erpRow) {
        const [uploadRow] = await query(
          `UPDATE scholardesk.document_uploads
           SET verification_status = 'returned',
               verification_remarks = $3,
               verified_by_subject = $4,
               verified_at = now()
           WHERE erp_student_id = $1 AND doc_code = $2 AND is_current = true AND verification_status = 'verified'
           RETURNING id::text`,
          [erpStudentId, docCode, trimmed, actorSubject],
        );
        if (!uploadRow) return { ok: false, status: 404, error: "Locked permanent document not found." };
        unlockedUploadId = Number(uploadRow.id);
      }

      await query(
        `INSERT INTO scholardesk.document_audit_log (
           erp_student_id, doc_code, upload_id, actor_subject, actor_role, action, remarks
         ) VALUES ($1, $2, $3, $4, $5, 'document.unlocked_exception', $6)`,
        [erpStudentId, docCode, unlockedUploadId, actorSubject, actorRole, trimmed],
      );
      return { ok: true };
    },

    async getPreviewTarget(source, id) {
      if (!/^\d+$/.test(id)) return null;
      if (source === "upload") {
        const [row] = await query(
          "SELECT erp_student_id, file_name, storage_key FROM scholardesk.document_uploads WHERE id = $1",
          [Number(id)],
        );
        if (!row) return null;
        return {
          erpStudentId: String(row.erp_student_id),
          fileName: String(row.file_name),
          storageKey: String(row.storage_key),
          storageRef: null,
        };
      }
      const [row] = await query(
        "SELECT erp_student_id, title, storage_ref FROM scholardesk.student_erp_documents WHERE id = $1",
        [Number(id)],
      );
      if (!row) return null;
      return {
        erpStudentId: String(row.erp_student_id),
        fileName: `${String(row.title).replace(/[^a-zA-Z0-9._-]/g, "_")}.pdf`,
        storageKey: null,
        storageRef: row.storage_ref ? String(row.storage_ref) : null,
      };
    },
  };
}
