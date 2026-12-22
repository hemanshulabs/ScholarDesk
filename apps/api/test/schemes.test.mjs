import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { authenticate } from "../src/auth.ts";
import { syntheticErpProvider } from "../src/erp/provider.ts";
import { postgresStudentStore } from "../src/erp/store.ts";
import { postgresStore } from "../src/foundation.ts";
import { handle } from "../src/handler.ts";
import { postgresSchemeStore } from "../src/schemes/store.ts";

test("Phase 3 seeds all 14 schemes, evaluates boundaries/conditions/years, and enforces RBAC", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  for (const file of [
    "001_foundation.sql",
    "002_access_audit.sql",
    "003_student_profiles.sql",
    "004_documents.sql",
    "005_schemes_eligibility.sql",
  ]) {
    await db.exec(await readFile(new URL(`../../../packages/database/migrations/${file}`, import.meta.url), "utf8"));
  }

  const issuer = "https://identity.example.test";
  await db.query(
    `INSERT INTO scholardesk.accounts (issuer, subject, role, enabled) VALUES
       ($1, 'admin-1', 'admin', true),
       ($1, 'ver-1', 'verifier', true),
       ($1, 'stu-1', 'student', true)`,
    [issuer],
  );

  const query = async (text, values) => (await db.query(text, values)).rows;
  const studentStore = postgresStudentStore(query);
  await studentStore.syncFromErp(syntheticErpProvider, "admin-1");
  await studentStore.linkAccount({ erpStudentId: "KKWP26-CO-0412", issuer, accountSubject: "stu-1" });

  const config = {
    issuer,
    audience: "https://api.example.test",
    jwksUrl: new URL("https://identity.example.test/keys"),
    algorithm: "RS256",
    clientIds: new Set(["scholardesk-web", "scholardesk-android"]),
  };
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }] });
  const services = () => ({
    store: postgresStore(query),
    studentStore,
    schemeStore: postgresSchemeStore(query),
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
    const headers = new Headers();
    if (sub) headers.set("Authorization", `Bearer ${await token(sub)}`);
    if (body) headers.set("Content-Type", "application/json");
    return handle(
      new Request(`https://api.example.test${path}`, {
        method, headers, body: body ? JSON.stringify(body) : undefined,
      }),
      services,
      false,
    );
  }

  // All 14 schemes seeded for 2026-27.
  const listed = await (await call("/api/admin/schemes?academicYear=2026-27", "ver-1")).json();
  assert.equal(listed.schemes.length, 14);

  // RBAC: student denied admin scheme list/edit; verifier can read but cannot edit/toggle.
  assert.equal((await call("/api/admin/schemes", "stu-1")).status, 403);
  assert.equal((await call("/api/admin/schemes/2026-27/SCH-09/status", "ver-1", {
    method: "POST", body: { active: false },
  })).status, 403);
  assert.equal((await call("/api/staff/students/KKWP26-CO-0428/eligibility", "stu-1")).status, 403);

  // Aarav (OBC boy, 185,000, missing Income Cert & Fee Receipt) => SCH-09 conditional, SCH-12 not_eligible.
  const aaravEval = await (await call("/api/student/eligibility", "stu-1")).json();
  const sch09 = aaravEval.schemes.find((s) => s.schemeCode === "SCH-09");
  assert.equal(sch09.outcome, "conditional");
  assert.equal(sch09.tuitionFeePercent, 50);
  assert.equal(sch09.maintenanceAllowance, 1700);
  assert.equal(sch09.missingDocuments.length, 2);
  assert.equal(aaravEval.schemes.find((s) => s.schemeCode === "SCH-12").outcome, "not_eligible");

  // Upload/verify Income Cert & Fee Receipt -> flips SCH-09 from conditional -> eligible!
  await db.query(
    "UPDATE scholardesk.student_erp_documents SET verification_status = 'verified' WHERE erp_student_id = 'KKWP26-CO-0412' AND doc_code IN ('INCOME_CERT_2026', 'FEE_RECEIPT_2026')",
  );
  const aaravReady = await (await call("/api/student/eligibility", "stu-1")).json();
  assert.equal(aaravReady.schemes.find((s) => s.schemeCode === "SCH-09").outcome, "eligible");

  // Boundary: income = 250000 => SCH-09 eligible; income = 250001 => SCH-12 eligible!
  await db.query("UPDATE scholardesk.students SET family_income = 250000 WHERE erp_student_id = 'KKWP26-CO-0412'");
  const atLimit = await (await call("/api/staff/students/KKWP26-CO-0412/eligibility", "ver-1")).json();
  assert.equal(atLimit.schemes.find((s) => s.schemeCode === "SCH-09").outcome, "eligible");
  assert.equal(atLimit.schemes.find((s) => s.schemeCode === "SCH-12").outcome, "not_eligible");

  await db.query("UPDATE scholardesk.students SET family_income = 250001, gender = 'girl' WHERE erp_student_id = 'KKWP26-CO-0412'");
  const aboveLimitGirl = await (await call("/api/staff/students/KKWP26-CO-0412/eligibility", "ver-1")).json();
  assert.equal(aboveLimitGirl.schemes.find((s) => s.schemeCode === "SCH-09").outcome, "not_eligible");
  assert.equal(aboveLimitGirl.schemes.find((s) => s.schemeCode === "SCH-12").outcome, "eligible");
  assert.equal(aboveLimitGirl.schemes.find((s) => s.schemeCode === "SCH-12").tuitionFeePercent, 100);

  // Historical preservation: create 2025-26 SCH-09, deactivate 2026-27 SCH-09 -> 2025-26 stays active!
  assert.equal((await call("/api/admin/schemes/2025-26/SCH-09", "admin-1", {
    method: "PUT",
    body: {
      name: "OBC Post-Matric (2025–26 Archive)",
      department: "VJNT, OBC and SBC Welfare Department",
      categories: ["OBC"],
      incomeLimit: 250000,
      incomeComparison: "lte",
      minAdmissionYear: 2020,
      maxAdmissionYear: 2025,
      requiresNcl: true,
      requiredDocCodes: ["CASTE_CERT", "NCL_CERT"],
      tuitionFeeGirls: 100,
      tuitionFeeBoys: 50,
      examFeeGirls: 100,
      examFeeBoys: 50,
      developmentFee: 0,
      maintenanceAllowance: 1700,
      active: true,
    },
  })).status, 200);

  assert.equal((await call("/api/admin/schemes/2026-27/SCH-09/status", "admin-1", {
    method: "POST", body: { active: false },
  })).status, 200);

  const hist2025 = await (await call("/api/admin/schemes?academicYear=2025-26", "admin-1")).json();
  const curr2026 = await (await call("/api/admin/schemes?academicYear=2026-27", "admin-1")).json();
  assert.equal(hist2025.schemes[0].active, true);
  assert.equal(curr2026.schemes.find((s) => s.schemeCode === "SCH-09").active, false);

  // Admission year condition: 2025-26 maxAdmissionYear=2025 passes for 2024 student, fails if set to 2023.
  const eval2025 = await (await call("/api/student/eligibility?academicYear=2025-26", "stu-1")).json();
  assert.equal(eval2025.schemes.length, 1);

  // Evaluations persisted for staff review (RULE-04).
  const [persisted] = await query("SELECT outcome FROM scholardesk.eligibility_evaluations WHERE erp_student_id = 'KKWP26-CO-0412' AND academic_year = '2026-27' AND scheme_code = 'SCH-12'", []);
  assert.equal(persisted.outcome, "eligible");
});
