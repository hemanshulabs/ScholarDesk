export const MAX_PDF_BYTES = 256 * 1024; // 262,144 bytes (CONF-09 pending college confirmation)

export type StudentCategory = "EBC" | "EWS" | "SEBC" | "SC" | "ST" | "OBC" | "VJNT" | "SBC" | "OPEN" | "MINORITY";
export type Gender = "girl" | "boy";
export type ApplicationStatus =
  | "Pending"
  | "Under Verification"
  | "Verified"
  | "Approved"
  | "Returned for Correction"
  | "Rejected";

export interface SchemeRule {
  id: string; // SCH-01..SCH-14
  name: string;
  department: string;
  categories: StudentCategory[];
  incomeLimit: number;
  incomeComparison: "lte" | "gt";
  requiresNcl: boolean;
  tuitionFeeGirls: number;
  tuitionFeeBoys: number;
  examFeeGirls: number;
  examFeeBoys: number;
  developmentFee: number;
  maintenanceAllowance: number;
  maintenanceIsUpTo?: boolean;
  referenceOnly: true; // CONF-05 pending official confirmation
}

// 2026–27 reference catalogue from SRS §§7.1–7.4 (pending CONF-05 confirmation).
export const REFERENCE_SCHEMES_2026_27: readonly SchemeRule[] = [
  {
    id: "SCH-01",
    name: "Dr. Panjabrao Deshmukh Vastigruh Nirvah Bhatta Yojna",
    department: "Directorate of Technical Education",
    categories: ["EBC", "EWS", "SEBC"],
    incomeLimit: 800000,
    incomeComparison: "lte",
    requiresNcl: false,
    tuitionFeeGirls: 0,
    tuitionFeeBoys: 0,
    examFeeGirls: 0,
    examFeeBoys: 0,
    developmentFee: 0,
    maintenanceAllowance: 51000,
    maintenanceIsUpTo: true,
    referenceOnly: true,
  },
  {
    id: "SCH-02",
    name: "Rajarshi Chhatrapati Shahu Maharaj Shikshan Shulk Shishyavrutti (EBC/EWS)",
    department: "Directorate of Technical Education",
    categories: ["OPEN", "EBC", "EWS"],
    incomeLimit: 800000,
    incomeComparison: "lte",
    requiresNcl: false,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 50,
    examFeeGirls: 100,
    examFeeBoys: 50,
    developmentFee: 0,
    maintenanceAllowance: 0,
    referenceOnly: true,
  },
  {
    id: "SCH-03",
    name: "Rajarshi Chhatrapati Shahu Maharaj Shikshan Shulk Shishyavrutti (SEBC)",
    department: "Directorate of Technical Education",
    categories: ["OPEN", "SEBC"],
    incomeLimit: 800000,
    incomeComparison: "lte",
    requiresNcl: true,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 50,
    examFeeGirls: 100,
    examFeeBoys: 50,
    developmentFee: 0,
    maintenanceAllowance: 0,
    referenceOnly: true,
  },
  {
    id: "SCH-04",
    name: "Scholarship for Students of Minority Communities",
    department: "Directorate of Technical Education",
    categories: ["MINORITY"],
    incomeLimit: 800000,
    incomeComparison: "lte",
    requiresNcl: false,
    tuitionFeeGirls: 0,
    tuitionFeeBoys: 0,
    examFeeGirls: 0,
    examFeeBoys: 0,
    developmentFee: 0,
    maintenanceAllowance: 25000,
    referenceOnly: true,
  },
  {
    id: "SCH-05",
    name: "Government of India Post-Matric Scholarship (SC)",
    department: "Social Justice and Special Assistance Department",
    categories: ["SC"],
    incomeLimit: 250000,
    incomeComparison: "lte",
    requiresNcl: false,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 100,
    examFeeGirls: 100,
    examFeeBoys: 100,
    developmentFee: 100,
    maintenanceAllowance: 5500,
    referenceOnly: true,
  },
  {
    id: "SCH-06",
    name: "Post-Matric Tuition Fee and Examination Fee (SC Freeship)",
    department: "Social Justice and Special Assistance Department",
    categories: ["SC"],
    incomeLimit: 250000,
    incomeComparison: "gt",
    requiresNcl: false,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 100,
    examFeeGirls: 100,
    examFeeBoys: 100,
    developmentFee: 100,
    maintenanceAllowance: 0,
    referenceOnly: true,
  },
  {
    id: "SCH-07",
    name: "Post-Matric Scholarship Scheme (ST)",
    department: "Tribal Development Department",
    categories: ["ST"],
    incomeLimit: 250000,
    incomeComparison: "lte",
    requiresNcl: false,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 100,
    examFeeGirls: 100,
    examFeeBoys: 100,
    developmentFee: 100,
    maintenanceAllowance: 5500,
    referenceOnly: true,
  },
  {
    id: "SCH-08",
    name: "Tuition Fee and Examination Fee for Tribal Students (ST Freeship)",
    department: "Tribal Development Department",
    categories: ["ST"],
    incomeLimit: 250000,
    incomeComparison: "gt",
    requiresNcl: false,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 100,
    examFeeGirls: 100,
    examFeeBoys: 100,
    developmentFee: 100,
    maintenanceAllowance: 0,
    referenceOnly: true,
  },
  {
    id: "SCH-09",
    name: "Post-Matric Scholarship to OBC Students",
    department: "VJNT, OBC and SBC Welfare Department",
    categories: ["OBC"],
    incomeLimit: 250000,
    incomeComparison: "lte",
    requiresNcl: true,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 50,
    examFeeGirls: 100,
    examFeeBoys: 50,
    developmentFee: 0,
    maintenanceAllowance: 1700,
    referenceOnly: true,
  },
  {
    id: "SCH-10",
    name: "Post-Matric Scholarship to VJNT Students",
    department: "VJNT, OBC and SBC Welfare Department",
    categories: ["VJNT"],
    incomeLimit: 250000,
    incomeComparison: "lte",
    requiresNcl: true,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 100,
    examFeeGirls: 100,
    examFeeBoys: 100,
    developmentFee: 0,
    maintenanceAllowance: 1700,
    referenceOnly: true,
  },
  {
    id: "SCH-11",
    name: "Post-Matric Scholarship to SBC Students",
    department: "VJNT, OBC and SBC Welfare Department",
    categories: ["SBC"],
    incomeLimit: 250000,
    incomeComparison: "lte",
    requiresNcl: true,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 100,
    examFeeGirls: 100,
    examFeeBoys: 100,
    developmentFee: 0,
    maintenanceAllowance: 1700,
    referenceOnly: true,
  },
  {
    id: "SCH-12",
    name: "Tuition Fees and Examination Fees to OBC Students (Freeship)",
    department: "VJNT, OBC and SBC Welfare Department",
    categories: ["OBC"],
    incomeLimit: 250000,
    incomeComparison: "gt",
    requiresNcl: true,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 50,
    examFeeGirls: 100,
    examFeeBoys: 50,
    developmentFee: 0,
    maintenanceAllowance: 0,
    referenceOnly: true,
  },
  {
    id: "SCH-13",
    name: "Tuition Fees and Examination Fees to SBC Students (Freeship)",
    department: "VJNT, OBC and SBC Welfare Department",
    categories: ["SBC"],
    incomeLimit: 250000,
    incomeComparison: "gt",
    requiresNcl: true,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 100,
    examFeeGirls: 100,
    examFeeBoys: 100,
    developmentFee: 0,
    maintenanceAllowance: 0,
    referenceOnly: true,
  },
  {
    id: "SCH-14",
    name: "Tuition Fees and Examination Fees to VJNT Students (Freeship)",
    department: "VJNT, OBC and SBC Welfare Department",
    categories: ["VJNT"],
    incomeLimit: 250000,
    incomeComparison: "gt",
    requiresNcl: true,
    tuitionFeeGirls: 100,
    tuitionFeeBoys: 100,
    examFeeGirls: 100,
    examFeeBoys: 100,
    developmentFee: 0,
    maintenanceAllowance: 0,
    referenceOnly: true,
  },
];

export interface StudentEligibilityInput {
  category: StudentCategory;
  gender: Gender;
  familyIncome: number;
  hasValidNcl: boolean;
  hasValidIncomeCertificate: boolean;
}

export interface EvaluatedScheme {
  id: string;
  name: string;
  department: string;
  eligible: boolean;
  reasons: string[];
  tuitionFeePercent: number;
  examFeePercent: number;
  developmentFeePercent: number;
  maintenanceAllowance: number;
  maintenanceIsUpTo: boolean;
  incomeLimit: number;
  incomeComparison: "lte" | "gt";
  requiresNcl: boolean;
  referenceOnly: true;
}

function inr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function evaluateSchemes(
  student: StudentEligibilityInput,
  schemes: readonly SchemeRule[] = REFERENCE_SCHEMES_2026_27,
): EvaluatedScheme[] {
  return schemes.map((scheme) => {
    const reasons: string[] = [];
    if (!scheme.categories.includes(student.category)) {
      reasons.push(`Applies to ${scheme.categories.join(" / ")} category`);
    }
    if (scheme.incomeComparison === "lte" && student.familyIncome > scheme.incomeLimit) {
      reasons.push(`Income must be up to ${inr(scheme.incomeLimit)}`);
    }
    if (scheme.incomeComparison === "gt" && student.familyIncome <= scheme.incomeLimit) {
      reasons.push(`Income must exceed ${inr(scheme.incomeLimit)}`);
    }
    if (scheme.requiresNcl && !student.hasValidNcl) {
      reasons.push("Valid Non-Creamy Layer Certificate required");
    }
    if (!student.hasValidIncomeCertificate) {
      reasons.push("Current A.Y. 2026–27 Income Certificate pending renewal");
    }

    return {
      id: scheme.id,
      name: scheme.name,
      department: scheme.department,
      eligible: reasons.every((r) => r.includes("pending renewal")),
      reasons,
      tuitionFeePercent: student.gender === "girl" ? scheme.tuitionFeeGirls : scheme.tuitionFeeBoys,
      examFeePercent: student.gender === "girl" ? scheme.examFeeGirls : scheme.examFeeBoys,
      developmentFeePercent: scheme.developmentFee,
      maintenanceAllowance: scheme.maintenanceAllowance,
      maintenanceIsUpTo: Boolean(scheme.maintenanceIsUpTo),
      incomeLimit: scheme.incomeLimit,
      incomeComparison: scheme.incomeComparison,
      requiresNcl: scheme.requiresNcl,
      referenceOnly: true,
    };
  });
}

export interface ChecklistRequirement {
  code: string;
  title: string;
  group: "common" | "category" | "renewal" | "conditional" | "academic";
  permanent: boolean;
  mandatory: boolean;
}

const COMMON_PERMANENT: ChecklistRequirement[] = [
  { code: "ADMISSION_LETTER", title: "Admission Confirmation Letter", group: "common", permanent: true, mandatory: true },
  { code: "DOMICILE_CERT", title: "Domicile Certificate", group: "common", permanent: true, mandatory: true },
  { code: "SSC_MARKSHEET", title: "SSC Marksheet", group: "common", permanent: true, mandatory: true },
  { code: "HSC_MARKSHEET", title: "HSC Marksheet", group: "common", permanent: true, mandatory: true },
  { code: "HSC_LEAVING_CERT", title: "HSC Leaving Certificate", group: "common", permanent: true, mandatory: true },
  { code: "PARENT_DECLARATION", title: "Parent/Guardian Beneficiary Declaration", group: "common", permanent: true, mandatory: true },
  { code: "RATION_CARD", title: "Ration Card", group: "common", permanent: true, mandatory: true },
];

const ANNUAL_RENEWALS: ChecklistRequirement[] = [
  { code: "INCOME_CERT_2026", title: "Income Certificate (2026–27)", group: "renewal", permanent: false, mandatory: true },
  { code: "FEE_RECEIPT_2026", title: "Admission Fee Receipt (2026–27)", group: "renewal", permanent: false, mandatory: true },
];

export function buildChecklist(
  category: StudentCategory,
  options: { yearOfStudy?: "FY" | "SY" | "TY"; hasGap?: boolean; isHosteller?: boolean; parentDeceased?: boolean } = {},
): ChecklistRequirement[] {
  const list: ChecklistRequirement[] = [...ANNUAL_RENEWALS, ...COMMON_PERMANENT];
  if (category === "EWS") {
    list.push({ code: "EWS_CERT", title: "EWS Certificate", group: "category", permanent: true, mandatory: true });
  } else if (category === "SEBC" || category === "OBC" || category === "VJNT" || category === "SBC") {
    list.push({ code: "CASTE_CERT", title: "Caste Certificate", group: "category", permanent: true, mandatory: true });
    list.push({ code: "NCL_CERT", title: "Non-Creamy Layer Certificate", group: "category", permanent: true, mandatory: true });
  } else if (category === "ST") {
    list.push({ code: "CASTE_CERT", title: "Caste Certificate", group: "category", permanent: true, mandatory: true });
    list.push({ code: "CASTE_VALIDITY", title: "Caste Validity Certificate", group: "category", permanent: true, mandatory: true });
  } else if (category === "SC") {
    list.push({ code: "CASTE_CERT", title: "Caste Certificate", group: "category", permanent: true, mandatory: true });
  }

  if (options.yearOfStudy === "SY") {
    list.push({ code: "SY_FY_MARKSHEET", title: "SY-FY Summer Exam Marksheet", group: "academic", permanent: true, mandatory: false });
  } else if (options.yearOfStudy === "TY") {
    list.push({ code: "TY_MARKSHEETS", title: "TY-FY & SY Summer Exam Marksheets", group: "academic", permanent: true, mandatory: false });
  }
  if (options.hasGap) {
    list.push({ code: "GAP_CERT", title: "Gap Certificate", group: "conditional", permanent: false, mandatory: true });
  }
  if (options.parentDeceased) {
    list.push({ code: "DEATH_CERT", title: "Father/Guardian Death Certificate", group: "conditional", permanent: true, mandatory: true });
  }
  if (options.isHosteller) {
    list.push({ code: "HOSTELLER_CERT", title: "Hosteller Certificate", group: "conditional", permanent: false, mandatory: true });
  }
  return list;
}

export function validatePdfUpload(input: {
  fileName?: unknown;
  mimeType?: unknown;
  sizeBytes?: unknown;
  originalScanConfirmed?: unknown;
}): { ok: true } | { ok: false; error: string } {
  const fileName = typeof input.fileName === "string" ? input.fileName.trim() : "";
  const mimeType = typeof input.mimeType === "string" ? input.mimeType.trim().toLowerCase() : "";
  const sizeBytes = typeof input.sizeBytes === "number" ? input.sizeBytes : NaN;

  if (!fileName || !fileName.toLowerCase().endsWith(".pdf")) {
    return { ok: false, error: "Only PDF files are accepted." };
  }
  if (mimeType !== "application/pdf") {
    return { ok: false, error: "File content type must be application/pdf." };
  }
  if (!Number.isInteger(sizeBytes) || sizeBytes <= 0) {
    return { ok: false, error: "Enter a valid non-empty file size." };
  }
  if (sizeBytes > MAX_PDF_BYTES) {
    return { ok: false, error: "Maximum file size is 256 KB per document." };
  }
  if (input.originalScanConfirmed !== true) {
    return { ok: false, error: "Confirm this is a separate scan of the original document (no photocopies)." };
  }
  return { ok: true };
}

export const ALLOWED_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  Pending: ["Under Verification", "Returned for Correction", "Rejected"],
  "Under Verification": ["Verified", "Returned for Correction", "Rejected"],
  Verified: ["Approved", "Returned for Correction", "Rejected"],
  Approved: [],
  "Returned for Correction": ["Pending", "Under Verification", "Rejected"],
  Rejected: [],
};
