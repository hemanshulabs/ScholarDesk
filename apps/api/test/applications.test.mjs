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
import { postgresSchemeStore } from "../src/schemes/store.ts";

test("Phase 4 enforces draft/submit, all 6 SRS statuses, APP-03 doc lock, remarks, RBAC, history, and audit", async (t) => {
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
  await studentStore.syncFromErp(syntheticErpProvider, "admin-1");
  await studentStore.linkAccount({ erpStudentId: "KKWP26-CO-0412", issuer, accountSubject: "stu-1" });
  await studentStore.linkAccount({ erpStudentId: "KKWP26-CO-0428", issuer, accountSubject: "stu-2" });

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
    schemeStore,
    applicationStore,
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

  // Reject ineligible scheme application (Aarav OBC 185,000 cannot apply to SCH-12 freeship > 250,000).
  assert.equal((await call("/api/student/applications", "stu-1", {
    method: "POST", body: { schemeCode: "SCH-12", submit: true },
  })).status, 400);

  // Submitting before required documents are uploaded is blocked (409).
  assert.equal((await call("/api/student/applications", "stu-1", {
    method: "POST", body: { schemeCode: "SCH-09", submit: true },
  })).status, 409);

  // Save draft -> still allowed while uploading documents.
  const draftRes = await call("/api/student/applications", "stu-1", {
    method: "POST", body: { schemeCode: "SCH-09", submit: false, studentNote: "Checking docs" },
  });
  assert.equal(draftRes.status, 201);
  const code = (await draftRes.json()).application.applicationCode;

  // Duplicate submission blocked (409).
  assert.equal((await call("/api/student/applications", "stu-1", {
    method: "POST", body: { schemeCode: "SCH-09", submit: true },
  })).status, 409);

  // Cross-student access blocked (403).
  assert.equal((await call(`/api/student/applications/${code}`, "stu-2")).status, 403);

  // Draft hidden from staff queue.
  assert.equal((await (await call("/api/staff/applications", "ver-1")).json()).applications.length, 0);

  // Submitting draft while mandatory docs (Income Cert & Fee Receipt) are missing is blocked (409).
  assert.equal((await call(`/api/student/applications/${code}/submit`, "stu-1", {
    method: "POST", body: { studentNote: "Trying early submit" },
  })).status, 409);

  // Mark missing required docs present -> Submit draft -> Pending.
  await db.query(
    "UPDATE scholardesk.student_erp_documents SET verification_status = 'verified' WHERE erp_student_id = 'KKWP26-CO-0412' AND doc_code IN ('INCOME_CERT_2026', 'FEE_RECEIPT_2026')",
  );
  const submitted = await (await call(`/api/student/applications/${code}/submit`, "stu-1", {
    method: "POST", body: { studentNote: "Submitting for verification" },
  })).json();
  assert.equal(submitted.application.status, "pending");

  // Verifier starts review -> Under Verification.
  const underRev = await (await call(`/api/staff/applications/${code}/transition`, "ver-1", {
    method: "POST", body: { action: "start_review" },
  })).json();
  assert.equal(underRev.application.status, "under_verification");

  // APP-03: Block verify while a mandatory doc becomes missing/invalid again!
  await db.query(
    "UPDATE scholardesk.student_erp_documents SET verification_status = 'missing' WHERE erp_student_id = 'KKWP26-CO-0412' AND doc_code = 'INCOME_CERT_2026'",
  );
  assert.equal((await call(`/api/staff/applications/${code}/transition`, "ver-1", {
    method: "POST", body: { action: "verify" },
  })).status, 409);

  // Return without remarks blocked (400).
  assert.equal((await call(`/api/staff/applications/${code}/transition`, "ver-1", {
    method: "POST", body: { action: "return", remarks: "   " },
  })).status, 400);

  // Return with remarks -> Returned for Correction.
  const returned = await (await call(`/api/staff/applications/${code}/transition`, "ver-1", {
    method: "POST", body: { action: "return", remarks: "Upload 2026-27 Income Certificate and Fee Receipt." },
  })).json();
  assert.equal(returned.application.status, "returned_for_correction");

  // Resubmitting while doc is still missing is blocked (409).
  assert.equal((await call(`/api/student/applications/${code}/submit`, "stu-1", {
    method: "POST", body: { studentNote: "Not uploaded yet" },
  })).status, 409);

  // Student uploads/verifies docs -> resubmits -> Pending.
  await db.query(
    "UPDATE scholardesk.student_erp_documents SET verification_status = 'verified' WHERE erp_student_id = 'KKWP26-CO-0412' AND doc_code IN ('INCOME_CERT_2026', 'FEE_RECEIPT_2026')",
  );
  const resubmitted = await (await call(`/api/student/applications/${code}/submit`, "stu-1", {
    method: "POST", body: { studentNote: "Uploaded both documents" },
  })).json();
  assert.equal(resubmitted.application.status, "pending");

  // Verifier picks up again & verifies (now passes APP-03!).
  await call(`/api/staff/applications/${code}/transition`, "ver-1", { method: "POST", body: { action: "start_review" } });
  const verified = await (await call(`/api/staff/applications/${code}/transition`, "ver-1", {
    method: "POST", body: { action: "verify", remarks: "All docs verified." },
  })).json();
  assert.equal(verified.application.status, "verified");

  // Verifier cannot approve (403); HOD approves!
  assert.equal((await call(`/api/staff/applications/${code}/transition`, "ver-1", {
    method: "POST", body: { action: "approve" },
  })).status, 403);
  const approved = await (await call(`/api/staff/applications/${code}/transition`, "hod-1", {
    method: "POST", body: { action: "approve", remarks: "Approved by HOD." },
  })).json();
  assert.equal(approved.application.status, "approved");

  // Approved is terminal (409 on further transitions).
  assert.equal((await call(`/api/staff/applications/${code}/transition`, "admin-1", {
    method: "POST", body: { action: "reject", remarks: "Too late" },
  })).status, 409);

  // Full history & audit checks.
  assert.equal(approved.application.history.length, 8);
  assert.equal((await call("/api/staff/applications/audit", "ver-1")).status, 403);
  const auditBody = await (await call("/api/staff/applications/audit", "hod-1")).json();
  assert.equal(auditBody.entries.length, 8);

  // Reject path with mandatory reason (Meera / SCH-02). Save draft then submit once docs are ready.
  await db.query(
    `INSERT INTO scholardesk.student_erp_documents (erp_student_id, doc_code, title, doc_type, academic_year, permanent, locked, verification_status)
     VALUES ('KKWP26-CO-0428', 'DOMICILE_CERT', 'Domicile Certificate', 'permanent', '2026-27', true, true, 'verified')
     ON CONFLICT DO NOTHING`,
  );
  const meeraDraft = await call("/api/student/applications", "stu-2", {
    method: "POST", body: { schemeCode: "SCH-02", submit: false },
  });
  assert.equal(meeraDraft.status, 201);
  const meeraCode = (await meeraDraft.json()).application.applicationCode;
  assert.equal((await call(`/api/student/applications/${meeraCode}/submit`, "stu-2", { method: "POST" })).status, 409);
  await db.query(
    "UPDATE scholardesk.student_erp_documents SET verification_status = 'verified' WHERE erp_student_id = 'KKWP26-CO-0428' AND doc_code IN ('INCOME_CERT_2026', 'FEE_RECEIPT_2026', 'DOMICILE_CERT')",
  );
  assert.equal((await call(`/api/student/applications/${meeraCode}/submit`, "stu-2", { method: "POST" })).status, 200);
  assert.equal((await call(`/api/staff/applications/${meeraCode}/transition`, "ver-1", {
    method: "POST", body: { action: "reject", remarks: "" },
  })).status, 400);
  const rejected = await (await call(`/api/staff/applications/${meeraCode}/transition`, "ver-1", {
    method: "POST", body: { action: "reject", remarks: "Duplicate external scholarship claimed." },
  })).json();
  assert.equal(rejected.application.status, "rejected");
  assert.equal(rejected.application.rejectionReason, "Duplicate external scholarship claimed.");
});
