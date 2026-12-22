import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { authenticate } from "../src/auth.ts";
import { postgresStore } from "../src/foundation.ts";
import { handle } from "../src/handler.ts";
import { createFixtureDataset } from "../src/scholarship/fixtures.ts";
import { evaluateSchemes, MAX_PDF_BYTES, REFERENCE_SCHEMES_2026_27 } from "../src/scholarship/rules.ts";

test("shared Worker hides scholarship fixture routes before accessing services", async () => {
  for (const route of ["/api/student/overview", "/api/admin/reports/summary", "/api/admin/audit"]) {
    const result = await handle(new Request(`https://api.example.test${route}`), () => {
      assert.fail("Disabled fixture routes must not access configured services");
    }, false);
    assert.equal(result.status, 404);
  }
});

test("all 14 SRS 2026-27 schemes evaluate income boundaries, category, and NCL", () => {
  assert.equal(REFERENCE_SCHEMES_2026_27.length, 14);

  // OBC boundary: exactly 2,50,000 => Post-Matric eligible, Freeship NOT eligible
  const atLimit = evaluateSchemes({
    category: "OBC", gender: "boy", familyIncome: 250000, hasValidNcl: true, hasValidIncomeCertificate: true,
  });
  assert.equal(atLimit.find((s) => s.id === "SCH-09")?.eligible, true);
  assert.equal(atLimit.find((s) => s.id === "SCH-09")?.tuitionFeePercent, 50);
  assert.equal(atLimit.find((s) => s.id === "SCH-12")?.eligible, false);

  // OBC above 2,50,000 + girl => Freeship eligible with 100% tuition/exam
  const aboveLimitGirl = evaluateSchemes({
    category: "OBC", gender: "girl", familyIncome: 250001, hasValidNcl: true, hasValidIncomeCertificate: true,
  });
  assert.equal(aboveLimitGirl.find((s) => s.id === "SCH-09")?.eligible, false);
  assert.equal(aboveLimitGirl.find((s) => s.id === "SCH-12")?.eligible, true);
  assert.equal(aboveLimitGirl.find((s) => s.id === "SCH-12")?.tuitionFeePercent, 100);

  // OBC missing NCL => ineligible
  const noNcl = evaluateSchemes({
    category: "OBC", gender: "boy", familyIncome: 185000, hasValidNcl: false, hasValidIncomeCertificate: true,
  });
  assert.equal(noNcl.find((s) => s.id === "SCH-09")?.eligible, false);
});

test("scholarship fixture routes enforce RBAC, permanent locks, PDF limits, and BR-11/BR-12", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(await readFile(new URL("../../../packages/database/migrations/001_foundation.sql", import.meta.url), "utf8"));
  const config = {
    issuer: "https://identity.example.test",
    audience: "https://api.example.test",
    jwksUrl: new URL("https://identity.example.test/keys"),
    algorithm: "RS256",
    clientIds: new Set(["scholardesk-web", "scholardesk-android"]),
  };
  await db.query(
    `INSERT INTO scholardesk.accounts (issuer, subject, role, enabled) VALUES
       ($1, 'stu-1', 'student', true),
       ($1, 'ver-1', 'verifier', true),
       ($1, 'hod-1', 'hod', true),
       ($1, 'adm-1', 'admin', true)`,
    [config.issuer],
  );
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }] });
  const store = postgresStore(async (text, values) => (await db.query(text, values)).rows);
  const fixtures = createFixtureDataset();
  const services = () => ({ store, fixtures, authenticate: (req) => authenticate(req, config, keys) });

  function token(sub) {
    return new SignJWT({ azp: "scholardesk-web" })
      .setProtectedHeader({ alg: "RS256", kid: "k1", typ: "at+jwt" })
      .setSubject(sub)
      .setIssuer(config.issuer)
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
    );
  }

  // Unauthenticated blocked
  assert.equal((await call("/api/student/overview")).status, 401);
  assert.equal((await call("/api/admin/reports/summary")).status, 401);

  // Student RBAC: own routes OK, staff/audit denied
  const overview = await (await call("/api/student/overview", "stu-1")).json();
  assert.equal(overview.source, "synthetic-fixture");
  assert.equal(overview.student.erpStudentId, "KKWP26-CO-0412");
  assert.equal(overview.application.status, "Returned for Correction");
  assert.equal((await call("/api/admin/reports/summary", "stu-1")).status, 403);
  assert.equal((await call("/api/admin/audit", "stu-1")).status, 403);

  // DOC-01: permanent locked document cannot be re-uploaded
  const lockedAttempt = await call("/api/student/documents/CASTE_CERT/upload", "stu-1", {
    method: "POST",
    body: { fileName: "caste.pdf", mimeType: "application/pdf", sizeBytes: 100000, originalScanConfirmed: true },
  });
  assert.equal(lockedAttempt.status, 409);

  // DOC-06/07: reject non-PDF, oversized >256KB, and unconfirmed photocopy
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST",
    body: { fileName: "income.jpg", mimeType: "image/jpeg", sizeBytes: 50000, originalScanConfirmed: true },
  })).status, 400);
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST",
    body: { fileName: "income.pdf", mimeType: "application/pdf", sizeBytes: MAX_PDF_BYTES + 1, originalScanConfirmed: true },
  })).status, 400);
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST",
    body: { fileName: "income.pdf", mimeType: "application/pdf", sizeBytes: 50000, originalScanConfirmed: false },
  })).status, 400);

  // BR-11: resubmission blocked while mandatory docs are missing
  assert.equal((await call("/api/student/applications/APP-2026-0412/resubmit", "stu-1", { method: "POST" })).status, 422);

  // Upload both required renewal PDFs (exact 256 KB boundary succeeds!)
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST",
    body: { fileName: "income-2026.pdf", mimeType: "application/pdf", sizeBytes: MAX_PDF_BYTES, originalScanConfirmed: true, certificateNumber: "INC-2026-9001" },
  })).status, 200);
  assert.equal((await call("/api/student/documents/FEE_RECEIPT_2026/upload", "stu-1", {
    method: "POST",
    body: { fileName: "fee-2026.pdf", mimeType: "application/pdf", sizeBytes: 120000, originalScanConfirmed: true },
  })).status, 200);

  // Resubmission succeeds now -> Pending
  const resubmitted = await call("/api/student/applications/APP-2026-0412/resubmit", "stu-1", { method: "POST" });
  assert.equal(resubmitted.status, 200);
  assert.equal((await resubmitted.json()).application.status, "Pending");

  // Staff workflow: verifier starts review, cannot skip remark on Return/Reject, cannot grant final Approval
  assert.equal((await call("/api/staff/applications/APP-2026-0412/decision", "ver-1", {
    method: "POST", body: { status: "Under Verification" },
  })).status, 200);
  assert.equal((await call("/api/staff/applications/APP-2026-0412/decision", "ver-1", {
    method: "POST", body: { status: "Returned for Correction", remark: "" },
  })).status, 400);
  assert.equal((await call("/api/staff/applications/APP-2026-0412/decision", "ver-1", {
    method: "POST", body: { status: "Verified", remark: "All original PDFs checked." },
  })).status, 200);
  assert.equal((await call("/api/staff/applications/APP-2026-0412/decision", "ver-1", {
    method: "POST", body: { status: "Approved" },
  })).status, 403);

  // HOD approves and reads audit log
  assert.equal((await call("/api/staff/applications/APP-2026-0412/decision", "hod-1", {
    method: "POST", body: { status: "Approved", remark: "Approved by HOD." },
  })).status, 200);
  assert.equal((await call("/api/admin/audit", "ver-1")).status, 403);
  const audit = await (await call("/api/admin/audit", "hod-1")).json();
  assert.ok(audit.entries.length >= 7);

  // Reports summary reflects live approved state
  const summary = await (await call("/api/admin/reports/summary", "ver-1")).json();
  assert.equal(summary.totalApplications, 3);
  assert.equal(summary.byStatus.Approved, 2);
});
