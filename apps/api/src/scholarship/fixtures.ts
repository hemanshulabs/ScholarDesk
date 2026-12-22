import type { Role } from "../foundation.ts";
import {
  buildChecklist,
  type ApplicationStatus,
  type Gender,
  type StudentCategory,
} from "./rules.ts";

export interface StudentRecord {
  erpStudentId: string;
  name: string;
  admissionNumber: string;
  admissionYear: number;
  course: string;
  department: string;
  academicYear: string;
  yearOfStudy: "FY" | "SY" | "TY";
  category: StudentCategory;
  gender: Gender;
  familyIncome: number;
  hasGap: boolean;
  isHosteller: boolean;
  parentDeceased: boolean;
}

export interface StudentDocument {
  code: string;
  title: string;
  group: "common" | "category" | "renewal" | "conditional" | "academic";
  source: "erp" | "upload";
  permanent: boolean;
  locked: boolean;
  mandatory: boolean;
  status: "verified" | "uploaded" | "missing" | "expired" | "pending_review";
  academicYear: string;
  certificateNumber?: string;
  uploadedAt?: string;
  validUntil?: string;
  sizeBytes?: number;
  fileName?: string;
}

export interface StatusHistoryEntry {
  status: ApplicationStatus;
  actor: string;
  actorRole: Role;
  remark: string;
  at: string;
}

export interface ScholarshipApplication {
  id: string;
  erpStudentId: string;
  academicYear: string;
  schemeId: string;
  schemeName: string;
  status: ApplicationStatus;
  submittedAt: string;
  updatedAt: string;
  latestRemark: string;
  history: StatusHistoryEntry[];
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  actorRole: Role;
  action: string;
  target: string;
  detail: string;
}

export interface FixtureDataset {
  source: "synthetic-fixture";
  students: Map<string, StudentRecord>;
  documents: Map<string, StudentDocument[]>;
  applications: Map<string, ScholarshipApplication>;
  pastApplications: Map<string, Array<{ id: string; academicYear: string; schemeName: string; status: ApplicationStatus; benefit: string }>>;
  auditLog: AuditEntry[];
  subjectToStudentId: Map<string, string>;
}

function makeDocs(
  student: StudentRecord,
  overrides: Record<string, Partial<StudentDocument>>,
): StudentDocument[] {
  return buildChecklist(student.category, {
    yearOfStudy: student.yearOfStudy,
    hasGap: student.hasGap,
    isHosteller: student.isHosteller,
    parentDeceased: student.parentDeceased,
  }).map((req) => {
    const base: StudentDocument = {
      code: req.code,
      title: req.title,
      group: req.group,
      source: req.permanent ? "erp" : "upload",
      permanent: req.permanent,
      locked: req.permanent,
      mandatory: req.mandatory,
      status: req.permanent ? "verified" : "missing",
      academicYear: student.academicYear,
    };
    return { ...base, ...(overrides[req.code] ?? {}) };
  });
}

// Synthetic development fixtures only — no real student records.
export function createFixtureDataset(): FixtureDataset {
  const aarav: StudentRecord = {
    erpStudentId: "KKWP26-CO-0412",
    name: "Aarav Kulkarni",
    admissionNumber: "ADM-2024-1187",
    admissionYear: 2024,
    course: "Diploma in Computer Engineering",
    department: "Computer Engineering",
    academicYear: "2026-27",
    yearOfStudy: "TY",
    category: "OBC",
    gender: "boy",
    familyIncome: 185000,
    hasGap: false,
    isHosteller: false,
    parentDeceased: false,
  };
  const meera: StudentRecord = {
    erpStudentId: "KKWP26-CO-0428",
    name: "Meera Deshmukh",
    admissionNumber: "ADM-2025-1304",
    admissionYear: 2025,
    course: "Diploma in Computer Engineering",
    department: "Computer Engineering",
    academicYear: "2026-27",
    yearOfStudy: "SY",
    category: "EBC",
    gender: "girl",
    familyIncome: 420000,
    hasGap: false,
    isHosteller: true,
    parentDeceased: false,
  };
  const rohan: StudentRecord = {
    erpStudentId: "KKWP26-ME-0109",
    name: "Rohan Pawar",
    admissionNumber: "ADM-2024-0912",
    admissionYear: 2024,
    course: "Diploma in Mechanical Engineering",
    department: "Mechanical Engineering",
    academicYear: "2026-27",
    yearOfStudy: "TY",
    category: "SC",
    gender: "boy",
    familyIncome: 210000,
    hasGap: false,
    isHosteller: false,
    parentDeceased: false,
  };

  const students = new Map([
    [aarav.erpStudentId, aarav],
    [meera.erpStudentId, meera],
    [rohan.erpStudentId, rohan],
  ]);

  const documents = new Map<string, StudentDocument[]>([
    [aarav.erpStudentId, makeDocs(aarav, {
      NCL_CERT: { validUntil: "2027-03-31", certificateNumber: "NCL-2024-77812" },
      INCOME_CERT_2026: { status: "missing", locked: false, source: "upload" },
      FEE_RECEIPT_2026: { status: "missing", locked: false, source: "upload" },
      TY_MARKSHEETS: { status: "pending_review", locked: false, source: "upload", fileName: "ty-fy-sy-marksheets.pdf", sizeBytes: 184320 },
    })],
    [meera.erpStudentId, makeDocs(meera, {
      INCOME_CERT_2026: {
        status: "uploaded", locked: false, source: "upload",
        certificateNumber: "INC-2026-54019", uploadedAt: "2026-12-12", validUntil: "2027-03-31",
        fileName: "meera-income-2026.pdf", sizeBytes: 142336,
      },
      FEE_RECEIPT_2026: {
        status: "uploaded", locked: false, source: "upload",
        uploadedAt: "2026-12-12", fileName: "meera-fee-2026.pdf", sizeBytes: 98304,
      },
      HOSTELLER_CERT: {
        status: "uploaded", locked: false, source: "upload",
        uploadedAt: "2026-12-12", fileName: "hostel-letter-2026.pdf", sizeBytes: 112640,
      },
      SY_FY_MARKSHEET: { status: "verified", locked: true, source: "erp" },
    })],
    [rohan.erpStudentId, makeDocs(rohan, {
      INCOME_CERT_2026: {
        status: "verified", locked: true, source: "upload",
        certificateNumber: "INC-2026-11904", uploadedAt: "2026-12-05", validUntil: "2027-03-31",
        fileName: "rohan-income-2026.pdf", sizeBytes: 131072,
      },
      FEE_RECEIPT_2026: {
        status: "verified", locked: true, source: "upload",
        uploadedAt: "2026-12-05", fileName: "rohan-fee-2026.pdf", sizeBytes: 86016,
      },
      TY_MARKSHEETS: { status: "verified", locked: true, source: "erp" },
    })],
  ]);

  const applications = new Map<string, ScholarshipApplication>([
    ["APP-2026-0412", {
      id: "APP-2026-0412",
      erpStudentId: aarav.erpStudentId,
      academicYear: "2026-27",
      schemeId: "SCH-09",
      schemeName: "Post-Matric Scholarship to OBC Students",
      status: "Returned for Correction",
      submittedAt: "2026-12-10T09:30:00Z",
      updatedAt: "2026-12-15T11:15:00Z",
      latestRemark: "Upload 2026–27 Income Certificate and Admission Fee Receipt (original scan PDF, max 256 KB).",
      history: [
        { status: "Pending", actor: "Aarav Kulkarni", actorRole: "student", remark: "Application submitted.", at: "2026-12-10T09:30:00Z" },
        { status: "Under Verification", actor: "Scholarship Desk", actorRole: "verifier", remark: "Checking permanent ERP documents.", at: "2026-12-12T10:00:00Z" },
        { status: "Returned for Correction", actor: "Scholarship Desk", actorRole: "verifier", remark: "Upload 2026–27 Income Certificate and Admission Fee Receipt (original scan PDF, max 256 KB).", at: "2026-12-15T11:15:00Z" },
      ],
    }],
    ["APP-2026-0428", {
      id: "APP-2026-0428",
      erpStudentId: meera.erpStudentId,
      academicYear: "2026-27",
      schemeId: "SCH-02",
      schemeName: "Rajarshi Chhatrapati Shahu Maharaj Shikshan Shulk Shishyavrutti (EBC/EWS)",
      status: "Under Verification",
      submittedAt: "2026-12-12T14:20:00Z",
      updatedAt: "2026-12-16T09:45:00Z",
      latestRemark: "All mandatory uploads attached; verifying original scans.",
      history: [
        { status: "Pending", actor: "Meera Deshmukh", actorRole: "student", remark: "Application submitted.", at: "2026-12-12T14:20:00Z" },
        { status: "Under Verification", actor: "Scholarship Desk", actorRole: "verifier", remark: "All mandatory uploads attached; verifying original scans.", at: "2026-12-16T09:45:00Z" },
      ],
    }],
    ["APP-2026-0109", {
      id: "APP-2026-0109",
      erpStudentId: rohan.erpStudentId,
      academicYear: "2026-27",
      schemeId: "SCH-05",
      schemeName: "Government of India Post-Matric Scholarship (SC)",
      status: "Approved",
      submittedAt: "2026-12-05T08:15:00Z",
      updatedAt: "2026-12-14T16:10:00Z",
      latestRemark: "Verified and approved for A.Y. 2026–27.",
      history: [
        { status: "Pending", actor: "Rohan Pawar", actorRole: "student", remark: "Application submitted.", at: "2026-12-05T08:15:00Z" },
        { status: "Under Verification", actor: "Scholarship Desk", actorRole: "verifier", remark: "Reviewing uploaded income certificate.", at: "2026-12-08T10:30:00Z" },
        { status: "Verified", actor: "Scholarship Desk", actorRole: "verifier", remark: "All mandatory documents verified.", at: "2026-12-11T15:00:00Z" },
        { status: "Approved", actor: "HOD Computer/Mech", actorRole: "hod", remark: "Verified and approved for A.Y. 2026–27.", at: "2026-12-14T16:10:00Z" },
      ],
    }],
  ]);

  const pastApplications = new Map([
    [aarav.erpStudentId, [
      { id: "APP-2025-0388", academicYear: "2025-26", schemeName: "Post-Matric Scholarship to OBC Students", status: "Approved" as ApplicationStatus, benefit: "50% fee + ₹1,700" },
    ]],
    [meera.erpStudentId, [
      { id: "APP-2025-0411", academicYear: "2025-26", schemeName: "Rajarshi Chhatrapati Shahu Maharaj (EBC/EWS)", status: "Approved" as ApplicationStatus, benefit: "100% tuition & exam fee" },
    ]],
    [rohan.erpStudentId, [
      { id: "APP-2025-0091", academicYear: "2025-26", schemeName: "GoI Post-Matric Scholarship (SC)", status: "Approved" as ApplicationStatus, benefit: "100% fee + ₹5,500" },
    ]],
  ]);

  const auditLog: AuditEntry[] = [
    { id: "AUD-001", at: "2026-12-14T16:10:00Z", actor: "HOD", actorRole: "hod", action: "application.approved", target: "APP-2026-0109", detail: "Approved GoI Post-Matric Scholarship (SC)." },
    { id: "AUD-002", at: "2026-12-15T11:15:00Z", actor: "Scholarship Desk", actorRole: "verifier", action: "application.returned", target: "APP-2026-0412", detail: "Returned for 2026–27 Income Certificate and Fee Receipt." },
    { id: "AUD-003", at: "2026-12-16T09:45:00Z", actor: "Scholarship Desk", actorRole: "verifier", action: "application.review_started", target: "APP-2026-0428", detail: "Moved to Under Verification." },
  ];

  return {
    source: "synthetic-fixture",
    students,
    documents,
    applications,
    pastApplications,
    auditLog,
    subjectToStudentId: new Map(),
  };
}
