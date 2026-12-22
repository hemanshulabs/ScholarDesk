export type ApplicationStatus =
  | "Pending"
  | "Under Verification"
  | "Verified"
  | "Approved"
  | "Returned for Correction"
  | "Rejected";

export interface FixtureDoc {
  code: string;
  title: string;
  source: "erp" | "upload";
  locked: boolean;
  mandatory: boolean;
  status: "verified" | "uploaded" | "missing" | "pending_review";
  detail: string;
}

export interface FixtureApplication {
  id: string;
  erpStudentId: string;
  studentName: string;
  department: string;
  yearOfStudy: string;
  category: string;
  familyIncome: number;
  admissionNumber: string;
  academicYear: string;
  schemeName: string;
  status: ApplicationStatus;
  latestRemark: string;
  updatedAt: string;
  documents: FixtureDoc[];
  history: Array<{ status: ApplicationStatus; actor: string; remark: string; at: string }>;
}

export interface FixtureAuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
}

export const INITIAL_APPLICATIONS: FixtureApplication[] = [
  {
    id: "APP-2026-0412",
    erpStudentId: "KKWP26-CO-0412",
    studentName: "Aarav Kulkarni",
    department: "Computer Engineering",
    yearOfStudy: "TY Diploma",
    category: "OBC",
    familyIncome: 185000,
    admissionNumber: "ADM-2024-1187",
    academicYear: "2026–27",
    schemeName: "Post-Matric Scholarship to OBC Students",
    status: "Returned for Correction",
    latestRemark: "Upload 2026–27 Income Certificate and Admission Fee Receipt (original scan PDF, max 256 KB).",
    updatedAt: "2026-12-15",
    documents: [
      { code: "INCOME_CERT_2026", title: "Income Certificate (2026–27)", source: "upload", locked: false, mandatory: true, status: "missing", detail: "Renewal required · PDF ≤ 256 KB" },
      { code: "FEE_RECEIPT_2026", title: "Admission Fee Receipt (2026–27)", source: "upload", locked: false, mandatory: true, status: "missing", detail: "Missing · PDF ≤ 256 KB" },
      { code: "CASTE_CERT", title: "Caste Certificate", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
      { code: "NCL_CERT", title: "Non-Creamy Layer Certificate", source: "erp", locked: true, mandatory: true, status: "verified", detail: "Valid till 31 Mar 2027 · Read-only" },
      { code: "DOMICILE_CERT", title: "Domicile Certificate", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
      { code: "SSC_HSC", title: "SSC & HSC Marksheets + LC", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
      { code: "COMMON_SET", title: "Admission, Ration & Declaration", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
    ],
    history: [
      { status: "Pending", actor: "Aarav Kulkarni", remark: "Application submitted.", at: "2026-12-10" },
      { status: "Under Verification", actor: "Scholarship Desk", remark: "Checking permanent ERP documents.", at: "2026-12-12" },
      { status: "Returned for Correction", actor: "Scholarship Desk", remark: "Upload 2026–27 Income Certificate and Admission Fee Receipt (original scan PDF, max 256 KB).", at: "2026-12-15" },
    ],
  },
  {
    id: "APP-2026-0428",
    erpStudentId: "KKWP26-CO-0428",
    studentName: "Meera Deshmukh",
    department: "Computer Engineering",
    yearOfStudy: "SY Diploma",
    category: "EBC",
    familyIncome: 420000,
    admissionNumber: "ADM-2025-1304",
    academicYear: "2026–27",
    schemeName: "Rajarshi Chhatrapati Shahu Maharaj (EBC/EWS)",
    status: "Under Verification",
    latestRemark: "All mandatory uploads attached; verifying original scans.",
    updatedAt: "2026-12-16",
    documents: [
      { code: "INCOME_CERT_2026", title: "Income Certificate (2026–27)", source: "upload", locked: false, mandatory: true, status: "uploaded", detail: "INC-2026-54019 · 139 KB PDF" },
      { code: "FEE_RECEIPT_2026", title: "Admission Fee Receipt (2026–27)", source: "upload", locked: false, mandatory: true, status: "uploaded", detail: "96 KB PDF" },
      { code: "HOSTELLER_CERT", title: "Hosteller Certificate", source: "upload", locked: false, mandatory: true, status: "uploaded", detail: "110 KB PDF" },
      { code: "DOMICILE_CERT", title: "Domicile Certificate", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
      { code: "SSC_HSC", title: "SSC & HSC Marksheets + LC", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
      { code: "COMMON_SET", title: "Admission, Ration & Declaration", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
    ],
    history: [
      { status: "Pending", actor: "Meera Deshmukh", remark: "Application submitted.", at: "2026-12-12" },
      { status: "Under Verification", actor: "Scholarship Desk", remark: "All mandatory uploads attached; verifying original scans.", at: "2026-12-16" },
    ],
  },
  {
    id: "APP-2026-0109",
    erpStudentId: "KKWP26-ME-0109",
    studentName: "Rohan Pawar",
    department: "Mechanical Engineering",
    yearOfStudy: "TY Diploma",
    category: "SC",
    familyIncome: 210000,
    admissionNumber: "ADM-2024-0912",
    academicYear: "2026–27",
    schemeName: "Government of India Post-Matric Scholarship (SC)",
    status: "Approved",
    latestRemark: "Verified and approved for A.Y. 2026–27.",
    updatedAt: "2026-12-14",
    documents: [
      { code: "INCOME_CERT_2026", title: "Income Certificate (2026–27)", source: "upload", locked: true, mandatory: true, status: "verified", detail: "INC-2026-11904 · Verified" },
      { code: "FEE_RECEIPT_2026", title: "Admission Fee Receipt (2026–27)", source: "upload", locked: true, mandatory: true, status: "verified", detail: "84 KB PDF · Verified" },
      { code: "CASTE_CERT", title: "Caste Certificate", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
      { code: "DOMICILE_CERT", title: "Domicile Certificate", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
      { code: "SSC_HSC", title: "SSC & HSC Marksheets + LC", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
      { code: "COMMON_SET", title: "Admission, Ration & Declaration", source: "erp", locked: true, mandatory: true, status: "verified", detail: "ERP verified · Read-only" },
    ],
    history: [
      { status: "Pending", actor: "Rohan Pawar", remark: "Application submitted.", at: "2026-12-05" },
      { status: "Under Verification", actor: "Scholarship Desk", remark: "Reviewing uploaded income certificate.", at: "2026-12-08" },
      { status: "Verified", actor: "Scholarship Desk", remark: "All mandatory documents verified.", at: "2026-12-11" },
      { status: "Approved", actor: "HOD", remark: "Verified and approved for A.Y. 2026–27.", at: "2026-12-14" },
    ],
  },
];

export const INITIAL_AUDIT: FixtureAuditEntry[] = [
  { id: "AUD-003", at: "2026-12-16 09:45", actor: "Scholarship Desk", action: "application.under_verification", target: "APP-2026-0428", detail: "Moved to Under Verification." },
  { id: "AUD-002", at: "2026-12-15 11:15", actor: "Scholarship Desk", action: "application.returned", target: "APP-2026-0412", detail: "Returned for 2026–27 Income Certificate and Fee Receipt." },
  { id: "AUD-001", at: "2026-12-14 16:10", actor: "HOD", action: "application.approved", target: "APP-2026-0109", detail: "Approved GoI Post-Matric Scholarship (SC)." },
];

export function statusClass(status: ApplicationStatus): string {
  if (status === "Approved" || status === "Verified") return "status-approved";
  if (status === "Rejected") return "status-rejected";
  return "status-pending";
}

export function docReadiness(app: FixtureApplication) {
  const mandatory = app.documents.filter((d) => d.mandatory);
  const ready = mandatory.filter((d) => d.status === "verified" || d.status === "uploaded").length;
  return { ready, total: mandatory.length, missing: mandatory.length - ready };
}
