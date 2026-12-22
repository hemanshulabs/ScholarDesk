import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { parseCap } from "../../admin/src/cap-workbook.ts";
import { postgresAccountStore } from "../src/accounts.ts";
import { postgresApplicationStore } from "../src/applications/store.ts";
import { postgresDocumentStore } from "../src/documents/store.ts";
import { capStore } from "../src/erp/cap.ts";
import { postgresStudentStore } from "../src/erp/store.ts";
import { handle } from "../src/handler.ts";
import { postgresReportStore } from "../src/reports/store.ts";
import { postgresSchemeStore } from "../src/schemes/store.ts";

function fakePdf(tag) {
  return new TextEncoder().encode(`%PDF-1.4\n% CAP E2E ${tag}\n%%EOF\n`);
}

function pdfForm(docTag, validUntil = "") {
  const form = new FormData();
  form.set("file", new File([fakePdf(docTag)], `${docTag}.pdf`, { type: "application/pdf" }));
  form.set("originalScanConfirmed", "true");
  form.set("academicYear", "2026-27");
  form.set("certificateNumber", `CERT-${docTag}`);
  if (validUntil) form.set("validUntil", validUntil);
  return form;
}

test("CAP-02 full onboarding and scholarship application lifecycle works end-to-end", async t => {
  const rows = [
    ["Civil Engineering"], ["CAP Round-I | Academic Year 2026–27"],
    ["Sr. No.", "Merit No.", "Merit %", "Application ID", "Name of the Candidate", "Gender", "Technical", "Category", "Seat Type"],
    [1, 42, 85, "CAP001", "Sample Student", "F", "Y", "NT-C", "NGNTCH"],
    [2, 55, 81, "CAP002", "Second Student", "M", "N", "OBC", "NGOBCH"],
    [3, null, null, null, "VACANT", null, null, null, "NGOPENH"],
  ];
  const { candidates, vacant } = parseCap(rows);
  assert.equal(vacant, 1);
  assert.equal(candidates.length, 2);
  assert.throws(() => parseCap([...rows, rows[3]]), /duplicate/);

  const db = new PGlite();
  t.after(() => db.close());
  for (const file of [
    "001_foundation.sql",
    "002_access_audit.sql",
    "003_student_profiles.sql",
    "004_documents.sql",
    "005_schemes_eligibility.sql",
    "008_applications_workflow.sql",
    "009_cap_roster.sql",
  ]) {
    await db.exec(await readFile(new URL("../../../packages/database/migrations/" + file, import.meta.url), "utf8"));
  }
  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user"(id text, name text, email text, "emailVerified" boolean, "createdAt" timestamptz DEFAULT now());
    INSERT INTO neon_auth."user"(id, name, email, "emailVerified") VALUES
      ('admin','Admin User','admin@example.org',true),
      ('ver','Verifier User','ver@example.org',true),
      ('hod','HOD User','hod@example.org',true),
      ('s','Sample Student','test@example.org',true),
      ('s2','Second Student','second@example.org',true),
      ('other','Unverified','other@example.org',false);
    INSERT INTO scholardesk.accounts(issuer, subject, role, enabled) VALUES
      ('issuer','admin','admin',true),
      ('issuer','ver','verifier',true),
      ('issuer','hod','hod',true),
      ('issuer','other','student',true);
  `);

  const query = async (sql, args) => (await db.query(sql, args)).rows;
  const objects = new Map();
  const documentStorage = {
    async putPdf(key, bytes) { objects.set(key, bytes); },
    async getPdf(key) { return objects.get(key) ?? null; },
  };
  const roleMap = async (subject) => {
    const [r] = await query("SELECT role FROM scholardesk.accounts WHERE issuer='issuer' AND subject=$1 AND enabled=true", [subject]);
    return r ? String(r.role) : null;
  };
  const accountStore = postgresAccountStore(query);
  const cap = capStore(query);
  const studentStore = postgresStudentStore(query);
  const documentStore = postgresDocumentStore(query);
  const schemeStore = postgresSchemeStore(query);
  const applicationStore = postgresApplicationStore(query);
  const reportStore = postgresReportStore(query);

  const call = (subject, path, { method, body, form } = {}) => handle(new Request("https://test.example/api/" + path, {
    method: method ?? (body || form ? "POST" : "GET"),
    headers: form ? undefined : { "Content-Type": "application/json" },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  }), () => ({
    authenticate: async () => ({ issuer: "issuer", subject }),
    store: { findRole: async (_i, sub) => roleMap(sub) },
    accountStore, cap, studentStore, documentStore, schemeStore, applicationStore, reportStore, documentStorage,
  }), false);

  // 1. Account approval (ACCESS-03): pending student cannot access CAP, gets approved by admin.
  assert.equal((await call("s", "me")).status, 403);
  assert.equal((await call("admin", "admin/accounts/s", { method: "PUT", body: { role: "student", enabled: true } })).status, 200);
  assert.equal((await call("admin", "admin/accounts/s2", { method: "PUT", body: { role: "student", enabled: true } })).status, 200);
  assert.equal((await call("s", "me")).status, 200);

  // 2. Import roster + reject student access + link only verified student email + confirm category.
  const admin = "admin/cap";
  assert.equal((await call("s", admin)).status, 403);
  assert.equal((await call("admin", admin, { body: { rows: candidates } }).then(r => r.json())).imported, 2);
  const link = { id: "CAP001", email: "test@example.org", category: "VJNT" };
  assert.equal((await call("admin", admin, { body: { ...link, email: "other@example.org" } })).status, 409);
  assert.equal((await call("admin", admin, { body: link })).status, 200);
  assert.equal((await call("admin", admin, { body: { id: "CAP002", email: "second@example.org", category: "OBC" } })).status, 200);
  assert.equal((await call("admin", admin, { body: { rows: candidates } }).then(r => r.json())).imported, 0);

  // 3. Student sees pending candidate, enters annual family income once.
  assert.equal((await call("other", "student/profile").then(r => r.json())).candidate, undefined);
  assert.equal((await call("s", "student/profile").then(r => r.json())).candidate.application_id, "CAP001");
  assert.equal((await call("other", "student/cap", { body: { income: 100 } })).status, 409);
  assert.equal((await call("s", "student/cap", { body: { income: -1 } })).status, 400);
  assert.equal((await call("s", "student/cap", { body: { income: 123000 } })).status, 200);
  assert.equal((await call("s", "student/cap", { body: { income: 999 } })).status, 409);
  assert.equal((await call("s2", "student/cap", { body: { income: 150000 } })).status, 200);

  const { profile } = await call("s", "student/profile").then(r => r.json());
  assert.equal(profile.familyIncome, 123000);
  assert.equal(profile.category, "VJNT");
  assert.equal(profile.erpStudentId, "CAP001");

  // 4. Eligibility reflects confirmed VJNT category and declared income (SCH-10).
  const elig = await call("s", "student/eligibility").then(r => r.json());
  const sch10 = elig.schemes.find(s => s.schemeCode === "SCH-10");
  assert.equal(sch10.outcome, "conditional");

  // 5. Malformed validUntil rejected cleanly (400).
  assert.equal((await call("s", "student/documents/INCOME_CERT_2026/upload", {
    form: pdfForm("bad-date", "31-03-2027"),
  })).status, 400);

  // 6. Submitting before required documents are uploaded is blocked (409). Draft stays allowed.
  assert.equal((await call("s", "student/applications", { body: { schemeCode: "SCH-10", submit: true } })).status, 409);
  const draftRes = await call("s", "student/applications", { body: { schemeCode: "SCH-10", submit: false, studentNote: "Initial draft" } });
  assert.equal(draftRes.status, 201);
  const appCode = (await draftRes.json()).application.applicationCode;
  assert.equal((await call("s", `student/applications/${appCode}/submit`, { body: { studentNote: "Too early" } })).status, 409);

  // 7. Upload required SCH-10 docs, verify PDF preview RBAC.
  let uploadId = "";
  for (const code of sch10.missingDocuments.map(d => d.docCode)) {
    const upRes = await call("s", `student/documents/${code}/upload`, { form: pdfForm(code, "2027-03-31") });
    assert.equal(upRes.status, 200);
    const upBody = await upRes.json();
    uploadId = upBody.uploadId;
    assert.equal((await call("ver", `staff/documents/${uploadId}/verify`, { body: { status: "verified", remarks: "Clear original scan" } })).status, 200);
  }
  const previewOk = await call("s", `documents/upload/${uploadId}/preview`);
  assert.equal(previewOk.status, 200);
  assert.equal(previewOk.headers.get("Content-Type"), "application/pdf");
  assert.equal((await call("s2", `documents/upload/${uploadId}/preview`)).status, 403);

  // 8. Submit -> start review -> return for correction -> resubmit -> verify -> verifier approve 403 -> HOD approve.
  assert.equal((await call("s", `student/applications/${appCode}/submit`, { body: { studentNote: "Ready for review" } })).status, 200);
  assert.equal((await call("ver", `staff/applications/${appCode}/transition`, { body: { action: "start_review" } })).status, 200);
  assert.equal((await call("ver", `staff/applications/${appCode}/transition`, { body: { action: "return", remarks: "" } })).status, 400);
  assert.equal((await call("ver", `staff/applications/${appCode}/transition`, { body: { action: "return", remarks: "Re-check scan quality" } })).status, 200);
  assert.equal((await call("s", `student/applications/${appCode}/submit`, { body: { studentNote: "Confirmed scans" } })).status, 200);
  assert.equal((await call("ver", `staff/applications/${appCode}/transition`, { body: { action: "start_review" } })).status, 200);
  assert.equal((await call("ver", `staff/applications/${appCode}/transition`, { body: { action: "verify" } })).status, 200);
  assert.equal((await call("ver", `staff/applications/${appCode}/transition`, { body: { action: "approve" } })).status, 403);
  const approved = await call("hod", `staff/applications/${appCode}/transition`, { body: { action: "approve", remarks: "Approved by HOD" } }).then(r => r.json());
  assert.equal(approved.application.status, "approved");

  // 9. Second student: submit blocked until docs uploaded, then rejection flow with mandatory reason.
  assert.equal((await call("s2", "student/applications", { body: { schemeCode: "SCH-09", submit: true } })).status, 409);
  const s2Elig = await call("s2", "student/eligibility").then(r => r.json());
  const s2Sch09 = s2Elig.schemes.find(s => s.schemeCode === "SCH-09");
  for (const code of s2Sch09.missingDocuments.map(d => d.docCode)) {
    const upRes = await call("s2", `student/documents/${code}/upload`, { form: pdfForm(`S2-${code}`, "2027-03-31") });
    assert.equal(upRes.status, 200);
  }
  const s2AppRes = await call("s2", "student/applications", { body: { schemeCode: "SCH-09", submit: true } });
  assert.equal(s2AppRes.status, 201);
  const s2Code = (await s2AppRes.json()).application.applicationCode;
  assert.equal((await call("ver", `staff/applications/${s2Code}/transition`, { body: { action: "reject", remarks: "" } })).status, 400);
  const rej = await call("ver", `staff/applications/${s2Code}/transition`, { body: { action: "reject", remarks: "Income certificate mismatch" } }).then(r => r.json());
  assert.equal(rej.application.status, "rejected");

  // 10. Status tracking + reports + unified audit reflect exact records.
  const tracked = await call("s", `student/applications/${appCode}`).then(r => r.json());
  assert.equal(tracked.application.history.length, 8);
  const approvedRep = await call("hod", "staff/reports?type=approved_applications").then(r => r.json());
  assert.equal(approvedRep.total, 1);
  const rejectedRep = await call("hod", "staff/reports?type=rejected_applications").then(r => r.json());
  assert.equal(rejectedRep.total, 1);
  const auditRes = await call("hod", "admin/audit/unified");
  assert.equal(auditRes.status, 200);
});
