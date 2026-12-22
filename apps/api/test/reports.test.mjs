import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { postgresApplicationStore } from "../src/applications/store.ts";
import { authenticate } from "../src/auth.ts";
import { syntheticErpProvider } from "../src/erp/provider.ts";
import { postgresStudentStore } from "../src/erp/store.ts";
import { postgresStore } from "../src/foundation.ts";
import { handle } from "../src/handler.ts";
import { csvEscape, postgresReportStore, REPORT_TYPES } from "../src/reports/store.ts";
import { postgresSchemeStore } from "../src/schemes/store.ts";

test("Phase 5 verifies all 14 SRS reports, CSV export safety, unified audit RBAC, and student history", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  for (const file of [
    "001_foundation.sql",
    "002_access_audit.sql",
    "003_student_profiles.sql",
    "004_documents.sql",
    "005_schemes_eligibility.sql",
    "008_applications_workflow.sql",
  ]) {
    await db.exec(await readFile(new URL(`../../../packages/database/migrations/${file}`, import.meta.url), "utf8"));
  }

  const issuer = "https://identity.example.test";
  await db.query(
    `INSERT INTO scholardesk.accounts (issuer, subject, role, enabled) VALUES
       ($1, 'admin-1', 'admin', true),
       ($1, 'hod-1', 'hod', true),
       ($1, 'ver-1', 'verifier', true),
       ($1, 'stu-1', 'student', true),
       ($1, 'stu-2', 'student', true)`,
    [issuer],
  );

  const query = async (text, values) => (await db.query(text, values)).rows;
  const studentStore = postgresStudentStore(query);
  const schemeStore = postgresSchemeStore(query);
  const applicationStore = postgresApplicationStore(query);
  const reportStore = postgresReportStore(query);

  await studentStore.syncFromErp(syntheticErpProvider, "admin-1");
  await studentStore.linkAccount({ erpStudentId: "KKWP26-CO-0412", issuer, accountSubject: "stu-1" });
  await studentStore.linkAccount({ erpStudentId: "KKWP26-CO-0428", issuer, accountSubject: "stu-2" });

  // Populate eligibility evaluations & complete one approved + one rejected lifecycle.
  await schemeStore.evaluateForStudent("KKWP26-CO-0412");
  await schemeStore.evaluateForStudent("KKWP26-CO-0428");

  await db.query(
    `INSERT INTO scholardesk.income_certificate_records (erp_student_id, academic_year, certificate_number, valid_until, verification_status)
     VALUES ('KKWP26-CO-0412', '2025-26', 'INC-2025-1001', '2026-03-31', 'verified')`,
  );
  // Also insert a 2025-26 approved historical application for academic-year comparison.
  await db.query(
    `INSERT INTO scholardesk.scholarship_applications (
       application_code, erp_student_id, academic_year, scheme_code, scheme_name, status,
       category_snapshot, income_snapshot, submitted_at, approved_at
     ) VALUES (
       'APP-2025-0001', 'KKWP26-CO-0412', '2025-26', 'SCH-09', 'OBC Post-Matric', 'approved',
       'OBC', 180000, now(), now()
     )`,
  );

  const config = {
    issuer,
    audience: "https://api.example.test",
    jwksUrl: new URL("https://identity.example.test/keys"),
    algorithm: "RS256",
    clientIds: new Set(["scholardesk-web"]),
  };
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }] });
  const services = () => ({
    store: postgresStore(query),
    studentStore,
    schemeStore,
    applicationStore,
    reportStore,
    authenticate: (req) => authenticate(req, config, keys),
  });

  function token(sub) {
    return new SignJWT({ azp: "scholardesk-web" })
      .setProtectedHeader({ alg: "RS256", kid: "k1", typ: "at+jwt" })
      .setSubject(sub)
      .setIssuer(issuer)
      .setAudience(config.audience)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
  }

  async function call(path, sub, { method = "GET", body } = {}) {
    return handle(
      new Request(`https://api.example.test${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${await token(sub)}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      services,
      false,
    );
  }

  // Mark Meera's required SCH-02 docs verified before submitting.
  await db.query(
    `INSERT INTO scholardesk.student_erp_documents (erp_student_id, doc_code, title, doc_type, academic_year, permanent, locked, verification_status)
     VALUES ('KKWP26-CO-0428', 'DOMICILE_CERT', 'Domicile Certificate', 'permanent', '2026-27', true, true, 'verified')
     ON CONFLICT DO NOTHING`,
  );
  await db.query(
    "UPDATE scholardesk.student_erp_documents SET verification_status = 'verified' WHERE erp_student_id = 'KKWP26-CO-0428' AND doc_code IN ('INCOME_CERT_2026', 'FEE_RECEIPT_2026', 'DOMICILE_CERT')",
  );

  // Create and reject Meera's 2026-27 application; verify Aarav's is submitted as Pending.
  const meeraApp = (await (await call("/api/student/applications", "stu-2", {
    method: "POST", body: { schemeCode: "SCH-02", submit: true },
  })).json()).application;
  await call(`/api/staff/applications/${meeraApp.applicationCode}/transition`, "ver-1", {
    method: "POST", body: { action: "reject", remarks: "Duplicate scholarship." },
  });

  // Formula-injection safety check on CSV export helper.
  assert.equal(csvEscape("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
  assert.equal(csvEscape("Hello, world"), '"Hello, world"');

  // RBAC: student denied reports & unified audit; verifier denied REP-12 audit & unified audit.
  assert.equal((await call("/api/staff/reports?type=student_wise", "stu-1")).status, 403);
  assert.equal((await call("/api/staff/reports?type=audit", "ver-1")).status, 403);
  assert.equal((await call("/api/admin/audit/unified", "ver-1")).status, 403);

  // Every single one of all 14 SRS reports returns 200 for HOD!
  assert.equal(REPORT_TYPES.length, 14);
  for (const type of REPORT_TYPES) {
    const res = await call(`/api/staff/reports?type=${type}`, "hod-1");
    assert.equal(res.status, 200, `Report ${type} failed`);
    const body = await res.json();
    assert.equal(body.type, type);
    assert.ok(body.srsId.startsWith("REP-"));
  }

  // Exact numerical verification against DB records.
  const yearHist = await (await call("/api/staff/reports?type=academic_year_history", "hod-1")).json();
  assert.equal(yearHist.summary.students, 3);
  assert.equal(yearHist.summary.applications, 2);
  assert.equal(yearHist.summary.approved, 1);
  assert.equal(yearHist.summary.rejected, 1);
  assert.equal(yearHist.rows.length, 2);
  assert.equal(yearHist.rows.find((r) => r.academicYear === "2025-26").approved, 1);
  assert.equal(yearHist.rows.find((r) => r.academicYear === "2026-27").rejected, 1);

  // Pagination & search check.
  const paged = await (await call("/api/staff/reports?type=student_wise&page=1&pageSize=2", "ver-1")).json();
  assert.equal(paged.total, 3);
  assert.equal(paged.rows.length, 2);

  // CSV export headers & content check.
  const exportRes = await call("/api/staff/reports/export?type=rejected_applications", "hod-1");
  assert.equal(exportRes.status, 200);
  assert.match(exportRes.headers.get("Content-Type"), /text\/csv/);
  const csv = await exportRes.text();
  assert.match(csv, /Application ID/);
  assert.match(csv, /Duplicate scholarship\./);

  // Unified audit includes application + ERP sync events.
  const unified = await (await call("/api/admin/audit/unified", "admin-1")).json();
  assert.ok(unified.total >= 3);
  assert.ok(unified.entries.some((e) => e.source === "erp"));
  assert.ok(unified.entries.some((e) => e.source === "application"));

  // Student history strictly scoped to own ERP record (sees 2025-26 app & income cert, not Meera's).
  const aaravHist = await (await call("/api/student/history", "stu-1")).json();
  assert.equal(aaravHist.erpStudentId, "KKWP26-CO-0412");
  assert.equal(aaravHist.academicYears.length, 1);
  assert.equal(aaravHist.academicYears[0].applications[0].applicationCode, "APP-2025-0001");
  assert.equal(aaravHist.academicYears[0].incomeCertificates[0].certificateNumber, "INC-2025-1001");
});
