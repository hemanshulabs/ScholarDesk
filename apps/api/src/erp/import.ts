import type { ErpAcademicRecord, ErpDocumentRecord, ErpStudentRecord } from "./provider.ts";

export interface StudentRowError {
  row: number;
  erpStudentId: string | null;
  error: string;
}

export interface ValidatedStudentInput {
  erpStudentId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  gender: "girl" | "boy" | "other";
  admissionNumber: string;
  admissionYear: number;
  admissionType: string;
  course: string;
  department: string;
  academicYear: string;
  yearOfStudy: "FY" | "SY" | "TY";
  category: string;
  subCategory: string | null;
  familyIncome: number;
  incomeSource: string;
  academicRecords: ErpAcademicRecord[];
  documents: ErpDocumentRecord[];
}

const VALID_YEARS_OF_STUDY = new Set(["FY", "SY", "TY"]);
const VALID_CATEGORIES = new Set(["OPEN", "OBC", "SC", "ST", "VJNT", "SBC", "EBC", "EWS", "SEBC", "MINORITY"]);

/** Minimal RFC-4180 CSV parser (handles BOM, CRLF/LF, quoted fields, escaped quotes). */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  return rows;
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function normalizeGender(raw: string): "girl" | "boy" | "other" {
  const v = raw.trim().toLowerCase();
  if (v === "girl" || v === "female" || v === "f") return "girl";
  if (v === "boy" || v === "male" || v === "m") return "boy";
  return "other";
}

function parseOptionalDate(raw: string): { ok: true; value: string | null } | { ok: false } {
  if (!raw) return { ok: true, value: null };
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { ok: true, value: raw };
  return { ok: false };
}

export function validateStudentObject(
  raw: Record<string, unknown>,
  rowNumber: number,
  sourceDefault = "manual-entry",
): { ok: true; value: ValidatedStudentInput } | { ok: false; error: StudentRowError } {
  const str = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string).trim() : String(raw[key] ?? "").trim());
  const erpStudentId = str("erpStudentId").toUpperCase();
  const fullName = str("fullName");
  const admissionNumber = str("admissionNumber");
  const course = str("course");
  const department = str("department");
  const academicYear = str("academicYear");
  const yearOfStudy = str("yearOfStudy").toUpperCase();
  const category = str("category").toUpperCase();
  const admissionYearRaw = str("admissionYear");
  const familyIncomeRaw = str("familyIncome").replace(/[₹,\s]/g, "");
  const dobRaw = str("dateOfBirth");
  const emailRaw = str("email").toLowerCase();

  const fail = (error: string): { ok: false; error: StudentRowError } => ({
    ok: false,
    error: { row: rowNumber, erpStudentId: erpStudentId || null, error },
  });

  if (!erpStudentId || !/^[A-Z0-9._/-]{3,64}$/.test(erpStudentId)) {
    return fail("Valid ERP Student ID is required (3–64 characters).");
  }
  if (!fullName || fullName.length < 2) return fail("Full name is required.");
  if (!admissionNumber) return fail("Admission number is required.");
  const admissionYear = Number(admissionYearRaw);
  if (!Number.isInteger(admissionYear) || admissionYear < 2000 || admissionYear > 2100) {
    return fail("Admission year must be a 4-digit year (2000–2100).");
  }
  if (!course) return fail("Course is required.");
  if (!department) return fail("Department is required.");
  if (!/^\d{4}-\d{2}$/.test(academicYear)) {
    return fail("Academic year must match YYYY-YY (for example, 2026-27).");
  }
  if (!VALID_YEARS_OF_STUDY.has(yearOfStudy)) {
    return fail("Year of study must be FY, SY, or TY.");
  }
  if (!VALID_CATEGORIES.has(category)) {
    return fail(`Unsupported category "${category}". Use OPEN, OBC, SC, ST, VJNT, SBC, EBC, EWS, SEBC, or MINORITY.`);
  }
  const familyIncome = Number(familyIncomeRaw);
  if (!Number.isFinite(familyIncome) || familyIncome < 0 || !Number.isInteger(Math.round(familyIncome))) {
    return fail("Family income must be a non-negative integer amount in INR.");
  }
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
    return fail(`Invalid email address "${emailRaw}".`);
  }
  const dob = parseOptionalDate(dobRaw);
  if (!dob.ok) return fail("Date of birth must use YYYY-MM-DD format.");

  const academicRecords: ErpAcademicRecord[] = [];
  if (Array.isArray(raw.academicRecords)) {
    for (const item of raw.academicRecords) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const recYear = String(r.academicYear ?? "").trim();
      const sem = String(r.semester ?? "").trim();
      const exam = String(r.examName ?? "").trim();
      const pctRaw = r.percentage === null || r.percentage === undefined || r.percentage === "" ? null : Number(r.percentage);
      const res = String(r.resultStatus ?? "Pass").trim() || "Pass";
      if (recYear && sem && exam) {
        if (pctRaw !== null && (!Number.isFinite(pctRaw) || pctRaw < 0 || pctRaw > 100)) {
          return fail(`Academic record percentage for ${sem} must be between 0 and 100.`);
        }
        academicRecords.push({
          academicYear: recYear,
          semester: sem,
          examName: exam,
          percentage: pctRaw,
          resultStatus: res,
        });
      }
    }
  } else {
    const sem = str("semester");
    const exam = str("examName");
    const pctStr = str("percentage");
    const recYear = str("recordAcademicYear") || academicYear;
    if (sem && exam) {
      const pct = pctStr ? Number(pctStr) : null;
      if (pct !== null && (!Number.isFinite(pct) || pct < 0 || pct > 100)) {
        return fail("Percentage must be between 0 and 100.");
      }
      academicRecords.push({
        academicYear: recYear,
        semester: sem,
        examName: exam,
        percentage: pct,
        resultStatus: str("resultStatus") || "Pass",
      });
    }
  }

  const documents: ErpDocumentRecord[] = [];
  if (Array.isArray(raw.documents)) {
    for (const item of raw.documents) {
      if (!item || typeof item !== "object") continue;
      const d = item as Record<string, unknown>;
      const docCode = String(d.docCode ?? "").trim().toUpperCase();
      const title = String(d.title ?? d.docTitle ?? docCode).trim();
      if (!docCode) continue;
      const docTypeRaw = String(d.docType ?? "permanent").trim().toLowerCase();
      const docType: ErpDocumentRecord["docType"] =
        docTypeRaw === "annual" || docTypeRaw === "academic" || docTypeRaw === "conditional" ? docTypeRaw : "permanent";
      const statusRaw = String(d.verificationStatus ?? d.docStatus ?? "pending").trim().toLowerCase();
      const verificationStatus: ErpDocumentRecord["verificationStatus"] =
        statusRaw === "verified" || statusRaw === "expired" || statusRaw === "missing" ? statusRaw : "pending";
      const permanent = Boolean(d.permanent ?? docType === "permanent");
      const locked = Boolean(d.locked ?? (permanent && verificationStatus === "verified"));
      documents.push({
        docCode,
        title,
        docType,
        academicYear: String(d.academicYear ?? academicYear).trim() || academicYear,
        permanent,
        locked,
        verificationStatus,
        certificateNumber: d.certificateNumber ? String(d.certificateNumber).trim() || null : null,
        issuedDate: d.issuedDate ? String(d.issuedDate).trim() || null : null,
        validUntil: d.validUntil ? String(d.validUntil).trim() || null : null,
        storageRef: d.storageRef ? String(d.storageRef).trim() || null : null,
      });
    }
  } else {
    const docCode = str("docCode").toUpperCase();
    if (docCode) {
      const docTypeRaw = str("docType").toLowerCase();
      const docType: ErpDocumentRecord["docType"] =
        docTypeRaw === "annual" || docTypeRaw === "academic" || docTypeRaw === "conditional" ? docTypeRaw : "permanent";
      const statusRaw = str("docStatus").toLowerCase();
      const verificationStatus: ErpDocumentRecord["verificationStatus"] =
        statusRaw === "verified" || statusRaw === "expired" || statusRaw === "missing" ? statusRaw : "pending";
      const permanentRaw = str("permanent").toLowerCase();
      const permanent = permanentRaw ? (permanentRaw === "true" || permanentRaw === "yes" || permanentRaw === "1") : docType === "permanent";
      const locked = permanent && verificationStatus === "verified";
      const issued = parseOptionalDate(str("issuedDate"));
      const validUntil = parseOptionalDate(str("validUntil"));
      if (!issued.ok || !validUntil.ok) {
        return fail("Document issuedDate and validUntil must use YYYY-MM-DD format.");
      }
      documents.push({
        docCode,
        title: str("docTitle") || docCode,
        docType,
        academicYear: str("docAcademicYear") || academicYear,
        permanent,
        locked,
        verificationStatus,
        certificateNumber: str("certificateNumber") || null,
        issuedDate: issued.value,
        validUntil: validUntil.value,
        storageRef: null,
      });
    }
  }

  return {
    ok: true,
    value: {
      erpStudentId,
      fullName,
      email: emailRaw || null,
      phone: str("phone") || null,
      dateOfBirth: dob.value,
      gender: normalizeGender(str("gender")),
      admissionNumber,
      admissionYear,
      admissionType: str("admissionType") || "Regular",
      course,
      department,
      academicYear,
      yearOfStudy: yearOfStudy as "FY" | "SY" | "TY",
      category,
      subCategory: str("subCategory") || null,
      familyIncome: Math.round(familyIncome),
      incomeSource: str("incomeSource") || sourceDefault,
      academicRecords,
      documents,
    },
  };
}

const HEADER_MAP: Record<string, string> = {
  erpstudentid: "erpStudentId",
  studentid: "erpStudentId",
  prn: "erpStudentId",
  fullname: "fullName",
  name: "fullName",
  email: "email",
  phone: "phone",
  mobile: "phone",
  dateofbirth: "dateOfBirth",
  dob: "dateOfBirth",
  gender: "gender",
  admissionnumber: "admissionNumber",
  admissionno: "admissionNumber",
  admissionyear: "admissionYear",
  admissiontype: "admissionType",
  course: "course",
  department: "department",
  dept: "department",
  academicyear: "academicYear",
  yearofstudy: "yearOfStudy",
  year: "yearOfStudy",
  category: "category",
  subcategory: "subCategory",
  familyincome: "familyIncome",
  income: "familyIncome",
  annualincome: "familyIncome",
  incomesource: "incomeSource",
  semester: "semester",
  examname: "examName",
  percentage: "percentage",
  resultstatus: "resultStatus",
  recordacademicyear: "recordAcademicYear",
  doccode: "docCode",
  documentcode: "docCode",
  doctitle: "docTitle",
  documenttitle: "docTitle",
  doctype: "docType",
  docstatus: "docStatus",
  documentstatus: "docStatus",
  docacademicyear: "docAcademicYear",
  certificatenumber: "certificateNumber",
  certificateno: "certificateNumber",
  issueddate: "issuedDate",
  validuntil: "validUntil",
  permanent: "permanent",
};

export function parseAndValidateStudentsCsv(csvText: string): {
  valid: ValidatedStudentInput[];
  errors: StudentRowError[];
} {
  const rows = parseCsv(csvText);
  if (rows.length < 2) {
    return {
      valid: [],
      errors: [{ row: 1, erpStudentId: null, error: "CSV must include a header row and at least one student row." }],
    };
  }
  const headers = rows[0].map((h) => HEADER_MAP[normalizeHeader(h)] ?? normalizeHeader(h));
  const required = ["erpStudentId", "fullName", "admissionNumber", "admissionYear", "course", "department", "academicYear", "yearOfStudy", "category", "familyIncome"];
  const missingCols = required.filter((col) => !headers.includes(col));
  if (missingCols.length > 0) {
    return {
      valid: [],
      errors: [{ row: 1, erpStudentId: null, error: `Missing required CSV column(s): ${missingCols.join(", ")}.` }],
    };
  }

  const valid: ValidatedStudentInput[] = [];
  const errors: StudentRowError[] = [];
  const seenIds = new Set<string>();
  const seenAdmissions = new Set<string>();

  for (let r = 1; r < rows.length; r++) {
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rows[r][c] ?? "";
    }
    const check = validateStudentObject(obj, r + 1, "college-csv");
    if (!check.ok) {
      errors.push(check.error);
      continue;
    }
    if (seenIds.has(check.value.erpStudentId)) {
      errors.push({ row: r + 1, erpStudentId: check.value.erpStudentId, error: "Duplicate ERP Student ID in this file." });
      continue;
    }
    if (seenAdmissions.has(check.value.admissionNumber.toUpperCase())) {
      errors.push({ row: r + 1, erpStudentId: check.value.erpStudentId, error: `Duplicate admission number "${check.value.admissionNumber}" in this file.` });
      continue;
    }
    seenIds.add(check.value.erpStudentId);
    seenAdmissions.add(check.value.admissionNumber.toUpperCase());
    valid.push(check.value);
  }
  return { valid, errors };
}

export function toErpStudentRecord(input: ValidatedStudentInput): ErpStudentRecord {
  return {
    erpStudentId: input.erpStudentId,
    fullName: input.fullName,
    email: input.email ?? "",
    phone: input.phone ?? "",
    dateOfBirth: input.dateOfBirth ?? "",
    gender: input.gender,
    admissionNumber: input.admissionNumber,
    admissionYear: input.admissionYear,
    admissionType: input.admissionType,
    course: input.course,
    department: input.department,
    academicYear: input.academicYear,
    yearOfStudy: input.yearOfStudy,
    category: input.category,
    subCategory: input.subCategory,
    familyIncome: input.familyIncome,
    incomeSource: input.incomeSource,
    academicRecords: input.academicRecords,
    documents: input.documents,
  };
}
