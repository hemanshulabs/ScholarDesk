export interface ErpAcademicRecord {
  academicYear: string;
  semester: string;
  examName: string;
  percentage: number | null;
  resultStatus: string;
}

export interface ErpDocumentRecord {
  docCode: string;
  title: string;
  docType: "permanent" | "annual" | "academic" | "conditional";
  academicYear: string;
  permanent: boolean;
  locked: boolean;
  verificationStatus: "verified" | "pending" | "expired" | "missing";
  certificateNumber: string | null;
  issuedDate: string | null;
  validUntil: string | null;
  storageRef: string | null;
}

export interface ErpStudentRecord {
  erpStudentId: string;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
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

export interface ErpProvider {
  readonly mode: "synthetic-erp" | "college-erp";
  fetchStudents(): Promise<ErpStudentRecord[]>;
}

// Synthetic ERP fixture data (no real student records). Replace via ErpProvider once CONF-01/CONF-02 are confirmed.
const SYNTHETIC_ERP_STUDENTS: readonly ErpStudentRecord[] = [
  {
    erpStudentId: "KKWP26-CO-0412",
    fullName: "Aarav Kulkarni",
    email: "aarav.kulkarni@example.edu",
    phone: "+91 90000 00412",
    dateOfBirth: "2007-04-18",
    gender: "boy",
    admissionNumber: "ADM-2024-1187",
    admissionYear: 2024,
    admissionType: "CAP Round I",
    course: "Diploma in Computer Engineering",
    department: "Computer Engineering",
    academicYear: "2026-27",
    yearOfStudy: "TY",
    category: "OBC",
    subCategory: "Non-Creamy Layer",
    familyIncome: 185000,
    incomeSource: "erp-last-verified",
    academicRecords: [
      { academicYear: "2024-25", semester: "Sem I", examName: "FY Winter 2024", percentage: 81.4, resultStatus: "Pass" },
      { academicYear: "2024-25", semester: "Sem II", examName: "FY Summer 2025", percentage: 83.2, resultStatus: "Pass" },
      { academicYear: "2025-26", semester: "Sem IV", examName: "SY Summer 2026", percentage: 84.6, resultStatus: "Pass" },
    ],
    documents: [
      { docCode: "ADMISSION_LETTER", title: "Admission Confirmation Letter", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "ADM-2024-1187", issuedDate: "2024-08-12", validUntil: null, storageRef: "erp://synthetic/0412/admission-letter.pdf" },
      { docCode: "FEE_RECEIPT_2026", title: "Admission Fee Receipt (2026–27)", docType: "annual", academicYear: "2026-27", permanent: false, locked: false, verificationStatus: "missing", certificateNumber: null, issuedDate: null, validUntil: null, storageRef: null },
      { docCode: "DOMICILE_CERT", title: "Domicile Certificate", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "DOM-MH-2024-3310", issuedDate: "2024-06-05", validUntil: null, storageRef: "erp://synthetic/0412/domicile.pdf" },
      { docCode: "SSC_MARKSHEET", title: "SSC Marksheet", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "SSC-2023-18821", issuedDate: "2023-06-02", validUntil: null, storageRef: "erp://synthetic/0412/ssc.pdf" },
      { docCode: "HSC_MARKSHEET", title: "HSC Marksheet", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "HSC-2024-44901", issuedDate: "2024-05-21", validUntil: null, storageRef: "erp://synthetic/0412/hsc.pdf" },
      { docCode: "HSC_LC", title: "HSC Leaving Certificate", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "LC-2024-0918", issuedDate: "2024-06-15", validUntil: null, storageRef: "erp://synthetic/0412/lc.pdf" },
      { docCode: "CASTE_CERT", title: "Caste Certificate", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "CST-OBC-2021-5521", issuedDate: "2021-07-10", validUntil: null, storageRef: "erp://synthetic/0412/caste.pdf" },
      { docCode: "NCL_CERT", title: "Non-Creamy Layer Certificate", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "NCL-2024-77812", issuedDate: "2024-04-02", validUntil: "2027-03-31", storageRef: "erp://synthetic/0412/ncl.pdf" },
      { docCode: "INCOME_CERT_2026", title: "Income Certificate (2026–27)", docType: "annual", academicYear: "2026-27", permanent: false, locked: false, verificationStatus: "missing", certificateNumber: null, issuedDate: null, validUntil: null, storageRef: null },
    ],
  },
  {
    erpStudentId: "KKWP26-CO-0428",
    fullName: "Meera Deshmukh",
    email: "meera.deshmukh@example.edu",
    phone: "+91 90000 00428",
    dateOfBirth: "2008-01-22",
    gender: "girl",
    admissionNumber: "ADM-2025-1304",
    admissionYear: 2025,
    admissionType: "CAP Round I",
    course: "Diploma in Computer Engineering",
    department: "Computer Engineering",
    academicYear: "2026-27",
    yearOfStudy: "SY",
    category: "EBC",
    subCategory: "Open (EBC)",
    familyIncome: 420000,
    incomeSource: "erp-last-verified",
    academicRecords: [
      { academicYear: "2025-26", semester: "Sem I", examName: "FY Winter 2025", percentage: 87.5, resultStatus: "Pass" },
      { academicYear: "2025-26", semester: "Sem II", examName: "FY Summer 2026", percentage: 89.1, resultStatus: "Pass" },
    ],
    documents: [
      { docCode: "ADMISSION_LETTER", title: "Admission Confirmation Letter", docType: "permanent", academicYear: "2025-26", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "ADM-2025-1304", issuedDate: "2025-08-09", validUntil: null, storageRef: "erp://synthetic/0428/admission-letter.pdf" },
      { docCode: "FEE_RECEIPT_2026", title: "Admission Fee Receipt (2026–27)", docType: "annual", academicYear: "2026-27", permanent: false, locked: false, verificationStatus: "verified", certificateNumber: "FEE-2026-1304", issuedDate: "2026-07-04", validUntil: null, storageRef: "erp://synthetic/0428/fee-2026.pdf" },
      { docCode: "DOMICILE_CERT", title: "Domicile Certificate", docType: "permanent", academicYear: "2025-26", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "DOM-MH-2025-6091", issuedDate: "2025-05-19", validUntil: null, storageRef: "erp://synthetic/0428/domicile.pdf" },
      { docCode: "SSC_MARKSHEET", title: "SSC Marksheet", docType: "permanent", academicYear: "2025-26", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "SSC-2024-72011", issuedDate: "2024-05-27", validUntil: null, storageRef: "erp://synthetic/0428/ssc.pdf" },
      { docCode: "INCOME_CERT_2026", title: "Income Certificate (2026–27)", docType: "annual", academicYear: "2026-27", permanent: false, locked: false, verificationStatus: "pending", certificateNumber: "INC-2026-54019", issuedDate: "2026-06-15", validUntil: "2027-03-31", storageRef: "erp://synthetic/0428/income-2026.pdf" },
      { docCode: "HOSTELLER_CERT", title: "Hosteller Certificate", docType: "conditional", academicYear: "2026-27", permanent: false, locked: false, verificationStatus: "pending", certificateNumber: "HST-2026-0082", issuedDate: "2026-07-10", validUntil: "2027-05-31", storageRef: "erp://synthetic/0428/hosteller.pdf" },
    ],
  },
  {
    erpStudentId: "KKWP26-ME-0109",
    fullName: "Rohan Pawar",
    email: "rohan.pawar@example.edu",
    phone: "+91 90000 00109",
    dateOfBirth: "2006-11-03",
    gender: "boy",
    admissionNumber: "ADM-2024-0912",
    admissionYear: 2024,
    admissionType: "CAP Round II",
    course: "Diploma in Mechanical Engineering",
    department: "Mechanical Engineering",
    academicYear: "2026-27",
    yearOfStudy: "TY",
    category: "SC",
    subCategory: null,
    familyIncome: 210000,
    incomeSource: "erp-last-verified",
    academicRecords: [
      { academicYear: "2024-25", semester: "Sem II", examName: "FY Summer 2025", percentage: 76.8, resultStatus: "Pass" },
      { academicYear: "2025-26", semester: "Sem IV", examName: "SY Summer 2026", percentage: 79.4, resultStatus: "Pass" },
    ],
    documents: [
      { docCode: "ADMISSION_LETTER", title: "Admission Confirmation Letter", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "ADM-2024-0912", issuedDate: "2024-08-18", validUntil: null, storageRef: "erp://synthetic/0109/admission-letter.pdf" },
      { docCode: "DOMICILE_CERT", title: "Domicile Certificate", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "DOM-MH-2024-1192", issuedDate: "2024-05-12", validUntil: null, storageRef: "erp://synthetic/0109/domicile.pdf" },
      { docCode: "SSC_MARKSHEET", title: "SSC Marksheet", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "SSC-2023-88211", issuedDate: "2023-06-02", validUntil: null, storageRef: "erp://synthetic/0109/ssc.pdf" },
      { docCode: "CASTE_CERT", title: "Caste Certificate", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "CST-SC-2020-3320", issuedDate: "2020-09-14", validUntil: null, storageRef: "erp://synthetic/0109/caste.pdf" },
      { docCode: "CASTE_VALIDITY", title: "Caste Validity Certificate", docType: "permanent", academicYear: "2024-25", permanent: true, locked: true, verificationStatus: "verified", certificateNumber: "CV-SC-2024-0912", issuedDate: "2024-07-02", validUntil: null, storageRef: "erp://synthetic/0109/caste-validity.pdf" },
      { docCode: "INCOME_CERT_2026", title: "Income Certificate (2026–27)", docType: "annual", academicYear: "2026-27", permanent: false, locked: true, verificationStatus: "verified", certificateNumber: "INC-2026-11904", issuedDate: "2026-06-01", validUntil: "2027-03-31", storageRef: "erp://synthetic/0109/income-2026.pdf" },
    ],
  },
];

export const syntheticErpProvider: ErpProvider = {
  mode: "synthetic-erp",
  async fetchStudents() {
    return structuredClone(SYNTHETIC_ERP_STUDENTS) as ErpStudentRecord[];
  },
};

export function createErpProvider(mode: string | undefined): ErpProvider | null {
  if (mode === "college-erp") {
    // Live college ERP adapter awaits CONF-01 / CONF-02 approval and credentials.
    return null;
  }
  return syntheticErpProvider;
}
