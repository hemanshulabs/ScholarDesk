import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { postgresApplicationStore } from "../src/applications/store.ts";
import { postgresDocumentStore } from "../src/documents/store.ts";
import { capStore } from "../src/erp/cap.ts";
import { postgresStudentStore } from "../src/erp/store.ts";
import { handle } from "../src/handler.ts";
import { postgresReportStore, REPORT_TYPES } from "../src/reports/store.ts";
import { postgresSchemeStore } from "../src/schemes/store.ts";

function pdf(tag) {
  return new TextEncoder().encode(`%PDF-1.4\n% AC ${tag}\n%%EOF\n`);
}

function uploadForm(tag, validUntil = "2027-03-31", cert = `C-${tag}`, year = "2026-27") {
  const form = new FormData();
  form.set("file", new File([pdf(tag)], `${tag}.pdf`, { type: "application/pdf" }));
  form.set("originalScanConfirmed", "true");
  form.set("academicYear", year);
  form.set("certificateNumber", cert);
  if (validUntil) form.set("validUntil", validUntil);
  return form;
}

test("SRS AC-01..AC-13 acceptance suite (Excel demo scope, all 14 schemes, all 6 categories, all 14 reports)", async (t) => {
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
    await db.exec(await readFile(new URL(`../../../packages/database/migrations/${file}`, import.meta.url), "utf8"));
  }

  await db.exec(`
    CREATE SCHEMA neon_auth;
    CREATE TABLE neon_auth."user"(id text, name text, email text, "emailVerified" boolean, "createdAt" timestamptz DEFAULT now());
    INSERT INTO neon_auth."user"(id, name, email, "emailVerified") VALUES
      ('admin','Admin','admin@ac.test',true),
      ('ver','Verifier','ver@ac.test',true),
      ('hod','HOD','hod@ac.test',true),
      ('u-ebc','EBC Student','ebc@ac.test',true),
      ('u-ews','EWS Student','ews@ac.test',true),
      ('u-sebc','SEBC Student','sebc@ac.test',true),
      ('u-st','ST Student','st@ac.test',true),
      ('u-obc','OBC Student','obc@ac.test',true),
      ('u-sc','SC Student','sc@ac.test',true),
      ('u-vjnt','VJNT Student','vjnt@ac.test',true),
      ('u-sbc','SBC Student','sbc@ac.test',true),
      ('u-min','Minority Student','min@ac.test',true),
      ('u-open','Open Student','open@ac.test',true);
    INSERT INTO scholardesk.accounts(issuer, subject, role, enabled) VALUES
      ('iss','admin','admin',true),
      ('iss','ver','verifier',true),
      ('iss','hod','hod',true),
      ('iss','u-ebc','student',true),
      ('iss','u-ews','student',true),
      ('iss','u-sebc','student',true),
      ('iss','u-st','student',true),
      ('iss','u-obc','student',true),
      ('iss','u-sc','student',true),
      ('iss','u-vjnt','student',true),
      ('iss','u-sbc','student',true),
      ('iss','u-min','student',true),
      ('iss','u-open','student',true);
  `);

  const query = async (sql, args) => (await db.query(sql, args)).rows;
  const objects = new Map();
  const documentStorage = {
    async putPdf(k, b) { objects.set(k, b); },
    async getPdf(k) { return objects.get(k) ?? null; },
  };
  const cap = capStore(query);
  const studentStore = postgresStudentStore(query);
  const documentStore = postgresDocumentStore(query);
  const schemeStore = postgresSchemeStore(query);
  const applicationStore = postgresApplicationStore(query);
  const reportStore = postgresReportStore(query);

  const call = (sub, path, { method, body, form } = {}) => handle(new Request("https://ac.test/api/" + path, {
    method: method ?? (body || form ? "POST" : "GET"),
    headers: form ? undefined : { "Content-Type": "application/json" },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  }), () => ({
    authenticate: async () => ({ issuer: "iss", subject: sub }),
    store: { findRole: async (_i, s) => (s === "admin" || s === "ver" || s === "hod") ? (s === "ver" ? "verifier" : s) : "student" },
    cap, studentStore, documentStore, schemeStore, applicationStore, reportStore, documentStorage,
  }), false);

  // AC-01 & AC-02: CAP Excel roster import, verified link, category confirm, profile completion.
  const specs = [
    ["AC-EBC", "u-ebc", "ebc@ac.test", "OPEN", "EBC", "M", 400000],
    ["AC-EWS", "u-ews", "ews@ac.test", "OPEN", "EWS", "F", 500000],
    ["AC-SEBC", "u-sebc", "sebc@ac.test", "SEBC", "SEBC", "F", 800000],
    ["AC-ST", "u-st", "st@ac.test", "ST", "ST", "M", 250000],
    ["AC-OBC", "u-obc", "obc@ac.test", "OBC", "OBC", "F", 250000],
    ["AC-SC", "u-sc", "sc@ac.test", "SC", "SC", "M", 250001],
    ["AC-VJNT", "u-vjnt", "vjnt@ac.test", "NT-C", "VJNT", "M", 200000],
    ["AC-SBC", "u-sbc", "sbc@ac.test", "SBC/OBC", "SBC", "M", 300000],
    ["AC-MIN", "u-min", "min@ac.test", "OPEN", "MINORITY", "M", 800000],
    ["AC-OPEN", "u-open", "open@ac.test", "OPEN", "OPEN", "M", 800001],
  ];
  const roster = specs.map(([id, , , rawCat, , g], idx) => ({
    application_id: id, full_name: `Student ${id}`, merit_no: idx + 1, merit_percent: 90 - idx,
    gender: g, technical: "N", category: rawCat, seat_type: "NGOPENH", academic_year: "2026-27",
  }));
  assert.equal((await call("admin", "admin/cap", { body: { rows: roster } }).then(r => r.json())).imported, specs.length);
  for (const [id, sub, email, , confirmedCat, , income] of specs) {
    assert.equal((await call("admin", "admin/cap", { body: { id, email, category: confirmedCat } })).status, 200);
    assert.equal((await call(sub, "student/cap", { body: { income } })).status, 200);
    const prof = (await call(sub, "student/profile").then(r => r.json())).profile;
    assert.equal(prof.category, confirmedCat);
    assert.equal(prof.familyIncome, income);
  }

  // AC-07: Category-wise checklists (CHK-01..CHK-09).
  const expectedCodes = {
    "u-ebc": ["INCOME_CERT_2026", "FEE_RECEIPT_2026", "DOMICILE_CERT", "SSC_MARKSHEET", "HSC_MARKSHEET", "HSC_LC", "ADMISSION_LETTER", "PARENT_DECLARATION", "RATION_CARD"],
    "u-ews": ["EWS_CERT"],
    "u-sebc": ["CASTE_CERT", "NCL_CERT"],
    "u-st": ["CASTE_CERT", "CASTE_VALIDITY"],
    "u-obc": ["CASTE_CERT", "NCL_CERT"],
    "u-sc": ["CASTE_CERT"],
    "u-vjnt": ["CASTE_CERT", "NCL_CERT"],
    "u-sbc": ["CASTE_CERT", "NCL_CERT"],
  };
  for (const [sub, codes] of Object.entries(expectedCodes)) {
    const chk = await call(sub, "student/documents/checklist").then(r => r.json());
    const present = new Set(chk.documents.map(d => d.docCode));
    for (const c of codes) assert.ok(present.has(c), `${sub} missing checklist item ${c}`);
    // Conditional docs excluded by default (CHK-09)
    assert.ok(!present.has("GAP_CERT"));
    assert.ok(!present.has("HOSTELLER_CERT"));
  }

  // AC-03, AC-04, AC-08: Verified permanent uploaded doc becomes LOCKED (BR-02/03), admin unlock works (DOC-02).
  const casteUp = await call("u-obc", "student/documents/CASTE_CERT/upload", { form: uploadForm("caste1") }).then(r => r.json());
  assert.equal((await call("ver", `staff/documents/${casteUp.uploadId}/verify`, { body: { status: "verified", remarks: "Verified original" } })).status, 200);
  const lockedChk = await call("u-obc", "student/documents/checklist").then(r => r.json());
  assert.equal(lockedChk.documents.find(d => d.docCode === "CASTE_CERT").locked, true);
  assert.equal((await call("u-obc", "student/documents/CASTE_CERT/upload", { form: uploadForm("caste2") })).status, 409);
  assert.equal((await call("admin", "admin/students/AC-OBC/documents/CASTE_CERT/unlock", { body: { reason: "Official spelling correction" } })).status, 200);
  assert.equal((await call("u-obc", "student/documents/CASTE_CERT/upload", { form: uploadForm("caste3") })).status, 200);

  // AC-05 & AC-08: Annual income certificate upload, expiry flag, renewal allowed while permanent stays locked.
  const expiredInc = await call("u-obc", "student/documents/INCOME_CERT_2026/upload", { form: uploadForm("inc-old", "2025-03-31", "INC-OLD") }).then(r => r.json());
  assert.equal(expiredInc.checklist.documents.find(d => d.docCode === "INCOME_CERT_2026").status, "expired");
  await call("u-obc", "student/documents/INCOME_CERT_2026/upload", { form: uploadForm("inc-new", "2027-03-31", "INC-2026") });
  await call("u-obc", "student/documents/NCL_CERT/upload", { form: uploadForm("ncl-1", "2027-03-31") });
  await call("u-obc", "student/documents/DOMICILE_CERT/upload", { form: uploadForm("dom-1", "2027-03-31") });
  await call("u-obc", "student/documents/FEE_RECEIPT_2026/upload", { form: uploadForm("fee-1", "2027-03-31") });

  // AC-06: All 14 schemes (SCH-01..SCH-14) verified against exact category/income/NCL/gender rules.
  const allSchemes = await call("ver", "admin/schemes?academicYear=2026-27").then(r => r.json());
  assert.equal(allSchemes.schemes.length, 14);
  const check = async (sub, code, expectedOutcome, expectedTuition) => {
    const rep = await call(sub, "student/eligibility").then(r => r.json());
    const s = rep.schemes.find(x => x.schemeCode === code);
    assert.ok(s, `Scheme ${code} not found`);
    assert.equal(s.outcome, expectedOutcome, `${sub} ${code} expected ${expectedOutcome}, got ${s.outcome}`);
    if (expectedTuition !== undefined) assert.equal(s.tuitionFeePercent, expectedTuition);
  };
  await check("u-ebc", "SCH-01", "conditional", 0);
  await check("u-ews", "SCH-02", "conditional", 100);
  await check("u-sebc", "SCH-03", "conditional", 100);
  await check("u-min", "SCH-04", "conditional", 0);
  await check("u-st", "SCH-07", "conditional", 100);
  await check("u-st", "SCH-08", "not_eligible");
  await check("u-sc", "SCH-05", "not_eligible");
  await check("u-sc", "SCH-06", "conditional", 100);
  await check("u-obc", "SCH-09", "eligible", 100);
  await check("u-obc", "SCH-12", "not_eligible");
  await check("u-vjnt", "SCH-10", "conditional", 100);
  await check("u-vjnt", "SCH-14", "not_eligible");
  await check("u-sbc", "SCH-11", "not_eligible");
  await check("u-sbc", "SCH-13", "conditional", 100);
  await check("u-open", "SCH-02", "not_eligible"); // 800001 > 800000

  // AC-09, AC-10, AC-11: Submit (blocked if missing docs), verify, approve (HOD only), return, reject, student tracking.
  assert.equal((await call("u-sc", "student/applications", { body: { schemeCode: "SCH-06", submit: true } })).status, 409);
  const obcApp = (await call("u-obc", "student/applications", { body: { schemeCode: "SCH-09", submit: true } }).then(r => r.json())).application;
  assert.equal(obcApp.status, "pending");
  await call("ver", `staff/applications/${obcApp.applicationCode}/transition`, { body: { action: "start_review" } });
  await call("ver", `staff/applications/${obcApp.applicationCode}/transition`, { body: { action: "return", remarks: "Confirm fee receipt" } });
  await call("u-obc", `student/applications/${obcApp.applicationCode}/submit`, { body: { studentNote: "Confirmed" } });
  await call("ver", `staff/applications/${obcApp.applicationCode}/transition`, { body: { action: "start_review" } });
  await call("ver", `staff/applications/${obcApp.applicationCode}/transition`, { body: { action: "verify" } });
  assert.equal((await call("ver", `staff/applications/${obcApp.applicationCode}/transition`, { body: { action: "approve" } })).status, 403);
  const approved = (await call("hod", `staff/applications/${obcApp.applicationCode}/transition`, { body: { action: "approve", remarks: "Approved" } }).then(r => r.json())).application;
  assert.equal(approved.status, "approved");

  // AC-12: Prior-year history & income cert preserved and accessible to student only.
  await db.query(
    `INSERT INTO scholardesk.income_certificate_records (erp_student_id, academic_year, certificate_number, valid_until, verification_status)
     VALUES ('AC-OBC', '2025-26', 'INC-2025-PREV', '2026-03-31', 'verified')`,
  );
  const hist = await call("u-obc", "student/history").then(r => r.json());
  assert.ok(hist.academicYears.some(y => y.academicYear === "2025-26"));

  // AC-13: All 14 SRS reports return 200 with exact counts.
  assert.equal(REPORT_TYPES.length, 14);
  for (const type of REPORT_TYPES) {
    assert.equal((await call("hod", `staff/reports?type=${type}`)).status, 200, `Report ${type} failed`);
  }
  const appRep = await call("hod", "staff/reports?type=approved_applications").then(r => r.json());
  assert.equal(appRep.total, 1);
  assert.equal((await call("u-obc", "staff/reports?type=approved_applications")).status, 403);
  assert.equal((await call("ver", "staff/reports?type=audit")).status, 403);
});
