export interface SchemeConfig {
  schemeCode: string;
  academicYear: string;
  name: string;
  department: string;
  categories: string[];
  incomeLimit: number;
  incomeComparison: "lte" | "gt";
  minAdmissionYear: number | null;
  maxAdmissionYear: number | null;
  requiresNcl: boolean;
  requiredDocCodes: string[];
  tuitionFeeGirls: number;
  tuitionFeeBoys: number;
  examFeeGirls: number;
  examFeeBoys: number;
  developmentFee: number;
  maintenanceAllowance: number;
  maintenanceIsUpTo: boolean;
  notes: string | null;
  referenceOnly: boolean;
  active: boolean;
  updatedAt: string | null;
}

export type EligibilityOutcome = "eligible" | "conditional" | "not_eligible";

export interface EligibilityCheck {
  label: string;
  passed: boolean;
  kind: "hard" | "document";
  detail: string;
}

export interface SchemeEvaluation {
  schemeCode: string;
  academicYear: string;
  name: string;
  department: string;
  outcome: EligibilityOutcome;
  incomeLimit: number;
  incomeComparison: "lte" | "gt";
  requiresNcl: boolean;
  tuitionFeePercent: number;
  examFeePercent: number;
  developmentFeePercent: number;
  maintenanceAllowance: number;
  maintenanceIsUpTo: boolean;
  referenceOnly: boolean;
  notes: string | null;
  checks: EligibilityCheck[];
  missingDocuments: Array<{ docCode: string; title: string; status: string }>;
  reasons: string[];
}

export interface StudentEligibilityReport {
  erpStudentId: string;
  fullName: string;
  academicYear: string;
  category: string;
  gender: string;
  familyIncome: number;
  admissionYear: number;
  verificationStatus: string;
  summary: {
    total: number;
    eligible: number;
    conditional: number;
    notEligible: number;
  };
  schemes: SchemeEvaluation[];
  personalizedChecklist: Array<{
    docCode: string;
    title: string;
    status: string;
    mandatory: boolean;
    locked: boolean;
  }>;
}

export interface SchemeStore {
  listSchemes(filters?: { academicYear?: string; activeOnly?: boolean }): Promise<{
    academicYears: string[];
    schemes: SchemeConfig[];
  }>;
  upsertScheme(input: Omit<SchemeConfig, "updatedAt">, actorSubject: string): Promise<SchemeConfig>;
  setActive(schemeCode: string, academicYear: string, active: boolean, actorSubject: string): Promise<SchemeConfig | null>;
  evaluateForStudent(erpStudentId: string, academicYear?: string): Promise<StudentEligibilityReport | null>;
}

function isPastDate(value: string | null | undefined): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return value < new Date().toISOString().slice(0, 10);
}

function inr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

function mapScheme(row: Record<string, unknown>): SchemeConfig {
  return {
    schemeCode: String(row.scheme_code),
    academicYear: String(row.academic_year),
    name: String(row.name),
    department: String(row.department),
    categories: (row.categories as string[]) ?? [],
    incomeLimit: Number(row.income_limit),
    incomeComparison: row.income_comparison === "gt" ? "gt" : "lte",
    minAdmissionYear: row.min_admission_year === null || row.min_admission_year === undefined ? null : Number(row.min_admission_year),
    maxAdmissionYear: row.max_admission_year === null || row.max_admission_year === undefined ? null : Number(row.max_admission_year),
    requiresNcl: Boolean(row.requires_ncl),
    requiredDocCodes: (row.required_doc_codes as string[]) ?? [],
    tuitionFeeGirls: Number(row.tuition_fee_girls),
    tuitionFeeBoys: Number(row.tuition_fee_boys),
    examFeeGirls: Number(row.exam_fee_girls),
    examFeeBoys: Number(row.exam_fee_boys),
    developmentFee: Number(row.development_fee),
    maintenanceAllowance: Number(row.maintenance_allowance),
    maintenanceIsUpTo: Boolean(row.maintenance_is_up_to),
    notes: row.notes ? String(row.notes) : null,
    referenceOnly: Boolean(row.reference_only),
    active: Boolean(row.active),
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export function validateSchemeInput(body: unknown): { ok: true; value: Omit<SchemeConfig, "updatedAt" | "schemeCode" | "academicYear"> } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "Invalid scheme payload." };
  const b = body as Record<string, unknown>;
  const name = typeof b.name === "string" ? b.name.trim() : "";
  const department = typeof b.department === "string" ? b.department.trim() : "";
  const categories = Array.isArray(b.categories)
    ? b.categories.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
    : [];
  const incomeLimit = typeof b.incomeLimit === "number" ? b.incomeLimit : NaN;
  const incomeComparison = b.incomeComparison === "gt" ? "gt" : b.incomeComparison === "lte" ? "lte" : null;
  if (!name || !department || categories.length === 0) {
    return { ok: false, error: "Name, department, and at least one category are required." };
  }
  if (!Number.isInteger(incomeLimit) || incomeLimit < 0 || !incomeComparison) {
    return { ok: false, error: "Provide a valid income limit and comparison (lte or gt)." };
  }
  const pct = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100 ? v : 0);
  const minAdm = typeof b.minAdmissionYear === "number" && Number.isInteger(b.minAdmissionYear) ? b.minAdmissionYear : null;
  const maxAdm = typeof b.maxAdmissionYear === "number" && Number.isInteger(b.maxAdmissionYear) ? b.maxAdmissionYear : null;
  if (minAdm !== null && maxAdm !== null && maxAdm < minAdm) {
    return { ok: false, error: "Maximum admission year cannot be before minimum admission year." };
  }
  const requiredDocCodes = Array.isArray(b.requiredDocCodes)
    ? [...new Set(b.requiredDocCodes.map((d) => String(d).trim().toUpperCase()).filter(Boolean))]
    : [];

  return {
    ok: true,
    value: {
      name,
      department,
      categories: [...new Set(categories)],
      incomeLimit,
      incomeComparison,
      minAdmissionYear: minAdm,
      maxAdmissionYear: maxAdm,
      requiresNcl: Boolean(b.requiresNcl),
      requiredDocCodes,
      tuitionFeeGirls: pct(b.tuitionFeeGirls),
      tuitionFeeBoys: pct(b.tuitionFeeBoys),
      examFeeGirls: pct(b.examFeeGirls),
      examFeeBoys: pct(b.examFeeBoys),
      developmentFee: pct(b.developmentFee),
      maintenanceAllowance: typeof b.maintenanceAllowance === "number" && Number.isInteger(b.maintenanceAllowance) && b.maintenanceAllowance >= 0 ? b.maintenanceAllowance : 0,
      maintenanceIsUpTo: Boolean(b.maintenanceIsUpTo),
      notes: typeof b.notes === "string" && b.notes.trim() ? b.notes.trim() : null,
      referenceOnly: b.referenceOnly === undefined ? true : Boolean(b.referenceOnly),
      active: b.active === undefined ? true : Boolean(b.active),
    },
  };
}

export function postgresSchemeStore(
  query: (text: string, values: unknown[]) => Promise<Record<string, unknown>[]>,
): SchemeStore {
  return {
    async listSchemes(filters = {}) {
      const yearRows = await query(
        "SELECT DISTINCT academic_year FROM scholardesk.scholarship_schemes ORDER BY academic_year DESC",
        [],
      );
      const academicYears = yearRows.map((r) => String(r.academic_year));

      const conditions: string[] = [];
      const values: unknown[] = [];
      if (filters.academicYear) {
        values.push(filters.academicYear);
        conditions.push(`academic_year = $${values.length}`);
      }
      if (filters.activeOnly) {
        conditions.push("active = true");
      }
      const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
      const rows = await query(
        `SELECT * FROM scholardesk.scholarship_schemes ${where} ORDER BY academic_year DESC, scheme_code ASC`,
        values,
      );
      return { academicYears, schemes: rows.map(mapScheme) };
    },

    async upsertScheme(input, actorSubject) {
      const [row] = await query(
        `INSERT INTO scholardesk.scholarship_schemes (
           scheme_code, academic_year, name, department, categories,
           income_limit, income_comparison, min_admission_year, max_admission_year,
           requires_ncl, required_doc_codes,
           tuition_fee_girls, tuition_fee_boys, exam_fee_girls, exam_fee_boys,
           development_fee, maintenance_allowance, maintenance_is_up_to,
           notes, reference_only, active, updated_by_subject, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5,
           $6, $7, $8, $9,
           $10, $11,
           $12, $13, $14, $15,
           $16, $17, $18,
           $19, $20, $21, $22, now()
         )
         ON CONFLICT (scheme_code, academic_year) DO UPDATE SET
           name = excluded.name,
           department = excluded.department,
           categories = excluded.categories,
           income_limit = excluded.income_limit,
           income_comparison = excluded.income_comparison,
           min_admission_year = excluded.min_admission_year,
           max_admission_year = excluded.max_admission_year,
           requires_ncl = excluded.requires_ncl,
           required_doc_codes = excluded.required_doc_codes,
           tuition_fee_girls = excluded.tuition_fee_girls,
           tuition_fee_boys = excluded.tuition_fee_boys,
           exam_fee_girls = excluded.exam_fee_girls,
           exam_fee_boys = excluded.exam_fee_boys,
           development_fee = excluded.development_fee,
           maintenance_allowance = excluded.maintenance_allowance,
           maintenance_is_up_to = excluded.maintenance_is_up_to,
           notes = excluded.notes,
           reference_only = excluded.reference_only,
           active = excluded.active,
           updated_by_subject = excluded.updated_by_subject,
           updated_at = now()
         RETURNING *`,
        [
          input.schemeCode, input.academicYear, input.name, input.department, input.categories,
          input.incomeLimit, input.incomeComparison, input.minAdmissionYear, input.maxAdmissionYear,
          input.requiresNcl, input.requiredDocCodes,
          input.tuitionFeeGirls, input.tuitionFeeBoys, input.examFeeGirls, input.examFeeBoys,
          input.developmentFee, input.maintenanceAllowance, input.maintenanceIsUpTo,
          input.notes, input.referenceOnly, input.active, actorSubject,
        ],
      );
      return mapScheme(row);
    },

    async setActive(schemeCode, academicYear, active, actorSubject) {
      const [row] = await query(
        `UPDATE scholardesk.scholarship_schemes
         SET active = $3, updated_by_subject = $4, updated_at = now()
         WHERE scheme_code = $1 AND academic_year = $2
         RETURNING *`,
        [schemeCode, academicYear, active, actorSubject],
      );
      return row ? mapScheme(row) : null;
    },

    async evaluateForStudent(erpStudentId, requestedYear) {
      const [student] = await query(
        "SELECT * FROM scholardesk.students WHERE erp_student_id = $1",
        [erpStudentId],
      );
      if (!student) return null;

      const academicYear = requestedYear?.trim() || String(student.academic_year);
      const [schemeRows, erpDocs, uploadRows, masterRows] = await Promise.all([
        query(
          "SELECT * FROM scholardesk.scholarship_schemes WHERE academic_year = $1 AND active = true ORDER BY scheme_code ASC",
          [academicYear],
        ),
        query(
          "SELECT doc_code, locked, verification_status, valid_until::text AS valid_until FROM scholardesk.student_erp_documents WHERE erp_student_id = $1",
          [erpStudentId],
        ),
        query(
          "SELECT doc_code, verification_status, valid_until::text AS valid_until FROM scholardesk.document_uploads WHERE erp_student_id = $1 AND academic_year = $2 AND is_current = true",
          [erpStudentId, academicYear],
        ),
        query("SELECT doc_code, title FROM scholardesk.document_master", []),
      ]);

      const titleByCode = new Map(masterRows.map((m) => [String(m.doc_code), String(m.title)]));
      const docState = new Map<string, { status: string; locked: boolean }>();
      for (const d of erpDocs) {
        const expired = isPastDate(d.valid_until ? String(d.valid_until) : null);
        docState.set(String(d.doc_code), {
          status: expired ? "expired" : String(d.verification_status),
          locked: Boolean(d.locked) && !expired,
        });
      }
      for (const u of uploadRows) {
        const expired = isPastDate(u.valid_until ? String(u.valid_until) : null);
        docState.set(String(u.doc_code), {
          status: expired ? "expired" : String(u.verification_status),
          locked: docState.get(String(u.doc_code))?.locked ?? false,
        });
      }

      const category = String(student.category).toUpperCase();
      const gender = String(student.gender);
      const income = Number(student.family_income);
      const admissionYear = Number(student.admission_year);

      const evaluated: SchemeEvaluation[] = [];
      const personalizedDocCodes = new Set<string>();

      for (const raw of schemeRows) {
        const scheme = mapScheme(raw);
        const checks: EligibilityCheck[] = [];
        const missingDocuments: Array<{ docCode: string; title: string; status: string }> = [];
        const reasons: string[] = [];

        const catMatch = scheme.categories.includes(category);
        checks.push({
          label: "Category",
          passed: catMatch,
          kind: "hard",
          detail: catMatch
            ? `${category} matches ${scheme.categories.join(" / ")}`
            : `Requires ${scheme.categories.join(" / ")} (yours: ${category})`,
        });
        if (!catMatch) reasons.push(`Applies to ${scheme.categories.join(" / ")} category.`);

        const incomeMatch = scheme.incomeComparison === "lte"
          ? income <= scheme.incomeLimit
          : income > scheme.incomeLimit;
        checks.push({
          label: "Family income",
          passed: incomeMatch,
          kind: "hard",
          detail: scheme.incomeComparison === "lte"
            ? (incomeMatch ? `${inr(income)} is within ${inr(scheme.incomeLimit)}` : `${inr(income)} exceeds ${inr(scheme.incomeLimit)}`)
            : (incomeMatch ? `${inr(income)} is above ${inr(scheme.incomeLimit)}` : `Must exceed ${inr(scheme.incomeLimit)} (yours: ${inr(income)})`),
        });
        if (!incomeMatch) {
          reasons.push(
            scheme.incomeComparison === "lte"
              ? `Income must be up to ${inr(scheme.incomeLimit)}.`
              : `Income must exceed ${inr(scheme.incomeLimit)}.`,
          );
        }

        if (scheme.minAdmissionYear !== null || scheme.maxAdmissionYear !== null) {
          const minOk = scheme.minAdmissionYear === null || admissionYear >= scheme.minAdmissionYear;
          const maxOk = scheme.maxAdmissionYear === null || admissionYear <= scheme.maxAdmissionYear;
          const admOk = minOk && maxOk;
          checks.push({
            label: "Admission year",
            passed: admOk,
            kind: "hard",
            detail: admOk ? `${admissionYear} meets requirement` : `Admission year ${admissionYear} outside allowed range`,
          });
          if (!admOk) reasons.push("Admission year does not meet scheme conditions.");
        }

        const reqDocs = new Set(scheme.requiredDocCodes);
        if (scheme.requiresNcl) reqDocs.add("NCL_CERT");

        for (const docCode of reqDocs) {
          const state = docState.get(docCode);
          const status = state?.status ?? "missing";
          const passed = status === "verified" || status === "pending_review";
          const title = titleByCode.get(docCode) ?? docCode;
          checks.push({
            label: title,
            passed,
            kind: "document",
            detail: passed ? (status === "verified" ? "Verified" : "Uploaded (pending review)") : status.replace(/_/g, " "),
          });
          if (!passed) {
            missingDocuments.push({ docCode, title, status });
            if (catMatch && incomeMatch) {
              reasons.push(`${title} is ${status.replace(/_/g, " ")}.`);
            }
          }
        }

        const hardFailed = checks.some((c) => c.kind === "hard" && !c.passed);
        const docFailed = missingDocuments.length > 0;
        const outcome: EligibilityOutcome = hardFailed
          ? "not_eligible"
          : docFailed
          ? "conditional"
          : "eligible";

        if (!hardFailed) {
          for (const d of reqDocs) personalizedDocCodes.add(d);
        }

        // Persist latest evaluation result for staff reporting (RULE-04).
        await query(
          `INSERT INTO scholardesk.eligibility_evaluations (
             erp_student_id, academic_year, scheme_code, outcome, missing_doc_codes, reasons, evaluated_at
           ) VALUES ($1, $2, $3, $4, $5, $6, now())
           ON CONFLICT (erp_student_id, academic_year, scheme_code) DO UPDATE SET
             outcome = excluded.outcome,
             missing_doc_codes = excluded.missing_doc_codes,
             reasons = excluded.reasons,
             evaluated_at = now()`,
          [
            erpStudentId,
            academicYear,
            scheme.schemeCode,
            outcome,
            missingDocuments.map((m) => m.docCode),
            reasons,
          ],
        );

        const isGirl = gender === "girl";
        evaluated.push({
          schemeCode: scheme.schemeCode,
          academicYear: scheme.academicYear,
          name: scheme.name,
          department: scheme.department,
          outcome,
          incomeLimit: scheme.incomeLimit,
          incomeComparison: scheme.incomeComparison,
          requiresNcl: scheme.requiresNcl,
          tuitionFeePercent: isGirl ? scheme.tuitionFeeGirls : scheme.tuitionFeeBoys,
          examFeePercent: isGirl ? scheme.examFeeGirls : scheme.examFeeBoys,
          developmentFeePercent: scheme.developmentFee,
          maintenanceAllowance: scheme.maintenanceAllowance,
          maintenanceIsUpTo: scheme.maintenanceIsUpTo,
          referenceOnly: scheme.referenceOnly,
          notes: scheme.notes,
          checks,
          missingDocuments,
          reasons,
        });
      }

      const personalizedChecklist = [...personalizedDocCodes].map((code) => ({
        docCode: code,
        title: titleByCode.get(code) ?? code,
        status: docState.get(code)?.status ?? "missing",
        mandatory: true,
        locked: docState.get(code)?.locked ?? false,
      }));

      return {
        erpStudentId,
        fullName: String(student.full_name),
        academicYear,
        category,
        gender,
        familyIncome: income,
        admissionYear,
        verificationStatus: String(student.verification_status),
        summary: {
          total: evaluated.length,
          eligible: evaluated.filter((s) => s.outcome === "eligible").length,
          conditional: evaluated.filter((s) => s.outcome === "conditional").length,
          notEligible: evaluated.filter((s) => s.outcome === "not_eligible").length,
        },
        schemes: evaluated,
        personalizedChecklist,
      };
    },
  };
}
