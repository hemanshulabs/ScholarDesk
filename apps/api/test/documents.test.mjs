import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { authenticate } from "../src/auth.ts";
import { MAX_PDF_BYTES, postgresDocumentStore } from "../src/documents/store.ts";
import { syntheticErpProvider } from "../src/erp/provider.ts";
import { postgresStudentStore } from "../src/erp/store.ts";
import { postgresStore } from "../src/foundation.ts";
import { handle } from "../src/handler.ts";

function fakePdf(tag = "v1", extraBytes = 0) {
  const head = new TextEncoder().encode(`%PDF-1.4\n% ScholarDesk ${tag}\n`);
  if (extraBytes <= 0) return head;
  const out = new Uint8Array(head.byteLength + extraBytes);
  out.set(head);
  return out;
}

function makeUploadForm({ fileName, mimeType = "application/pdf", bytes, confirmed = "true", certNumber = "", validUntil = "", academicYear = "2026-27" }) {
  const form = new FormData();
  form.set("file", new File([bytes], fileName, { type: mimeType }));
  form.set("originalScanConfirmed", confirmed);
  form.set("academicYear", academicYear);
  if (certNumber) form.set("certificateNumber", certNumber);
  if (validUntil) form.set("validUntil", validUntil);
  return form;
}

test("DOC-01..08 enforce permanent locks, PDF validation, duplicates, versioning, expiry, verification, and preview RBAC", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile(new URL("../../../packages/database/migrations/001_foundation.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../../../packages/database/migrations/002_access_audit.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../../../packages/database/migrations/003_student_profiles.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../../../packages/database/migrations/004_documents.sql", import.meta.url), "utf8"));

  const issuer = "https://identity.example.test";
  await db.query(
    `INSERT INTO scholardesk.accounts (issuer, subject, role, enabled) VALUES
       ($1, 'admin-1', 'admin', true),
       ($1, 'ver-1', 'verifier', true),
       ($1, 'stu-1', 'student', true),
       ($1, 'stu-2', 'student', true)`,
    [issuer],
  );

  const query = async (text, values) => (await db.query(text, values)).rows;
  const studentStore = postgresStudentStore(query);
  await studentStore.syncFromErp(syntheticErpProvider, "admin-1");
  await studentStore.linkAccount({ erpStudentId: "KKWP26-CO-0412", issuer, accountSubject: "stu-1" });
  await studentStore.linkAccount({ erpStudentId: "KKWP26-CO-0428", issuer, accountSubject: "stu-2" });

  // Force one ERP cert expired to verify expiry detection (DOC-08).
  await db.query(
    "UPDATE scholardesk.student_erp_documents SET valid_until = '2025-03-31' WHERE erp_student_id = 'KKWP26-CO-0412' AND doc_code = 'NCL_CERT'",
  );

  const objects = new Map();
  const documentStorage = {
    async putPdf(key, bytes) { objects.set(key, bytes); },
    async getPdf(key) { return objects.get(key) ?? null; },
  };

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
    documentStore: postgresDocumentStore(query),
    documentStorage,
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

  async function call(path, sub, { method = "GET", body, form } = {}) {
    const headers = new Headers();
    if (sub) headers.set("Authorization", `Bearer ${await token(sub)}`);
    if (body) headers.set("Content-Type", "application/json");
    return handle(
      new Request(`https://api.example.test${path}`, {
        method, headers, body: form ?? (body ? JSON.stringify(body) : undefined),
      }),
      services,
      false,
    );
  }

  // Checklist shows expired NCL flagged (DOC-08) and permanent Caste Certificate locked (DOC-01).
  const checklistRes = await (await call("/api/student/documents/checklist", "stu-1")).json();
  const ncl = checklistRes.documents.find((d) => d.docCode === "NCL_CERT");
  assert.equal(ncl.expired, true);
  assert.equal(ncl.status, "expired");
  const caste = checklistRes.documents.find((d) => d.docCode === "CASTE_CERT");
  assert.equal(caste.locked, true);

  // DOC-01: locked permanent document upload rejected (409).
  assert.equal((await call("/api/student/documents/CASTE_CERT/upload", "stu-1", {
    method: "POST",
    form: makeUploadForm({ fileName: "caste.pdf", bytes: fakePdf("caste") }),
  })).status, 409);

  // DOC-06 / DOC-07: reject wrong extension, wrong MIME, fake non-PDF bytes, >256 KB, unconfirmed scan.
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST", form: makeUploadForm({ fileName: "income.png", bytes: fakePdf() }),
  })).status, 400);
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST", form: makeUploadForm({ fileName: "income.pdf", mimeType: "text/plain", bytes: fakePdf() }),
  })).status, 400);
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST", form: makeUploadForm({ fileName: "income.pdf", bytes: new TextEncoder().encode("NOT A PDF") }),
  })).status, 400);
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST", form: makeUploadForm({ fileName: "big.pdf", bytes: fakePdf("big", MAX_PDF_BYTES) }),
  })).status, 400);
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST", form: makeUploadForm({ fileName: "income.pdf", bytes: fakePdf(), confirmed: "false" }),
  })).status, 400);

  // Upload valid Income Certificate v1 (DOC-04).
  const v1Bytes = fakePdf("income-v1");
  const up1 = await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST",
    form: makeUploadForm({ fileName: "income-2026.pdf", bytes: v1Bytes, certNumber: "INC-2026-0001", validUntil: "2027-03-31" }),
  });
  assert.equal(up1.status, 200);
  const up1Json = await up1.json();
  assert.ok(up1Json.uploadId);

  // Duplicate identical file rejected (409).
  assert.equal((await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST",
    form: makeUploadForm({ fileName: "income-2026.pdf", bytes: v1Bytes, certNumber: "INC-2026-0001", validUntil: "2027-03-31" }),
  })).status, 409);

  // Staff returns v1 for correction (remark required!).
  assert.equal((await call(`/api/staff/documents/${up1Json.uploadId}/verify`, "ver-1", {
    method: "POST", body: { status: "returned", remarks: "" },
  })).status, 400);
  assert.equal((await call(`/api/staff/documents/${up1Json.uploadId}/verify`, "ver-1", {
    method: "POST", body: { status: "returned", remarks: "Scan is blurry; upload clearer original." },
  })).status, 200);

  // Student uploads v2 -> history keeps both v1 and v2 (DOC-05).
  const up2 = await (await call("/api/student/documents/INCOME_CERT_2026/upload", "stu-1", {
    method: "POST",
    form: makeUploadForm({ fileName: "income-2026-clear.pdf", bytes: fakePdf("income-v2"), certNumber: "INC-2026-0002", validUntil: "2027-03-31" }),
  })).json();
  const afterV2 = await (await call("/api/staff/students/KKWP26-CO-0412/documents", "ver-1")).json();
  assert.equal(afterV2.history.length, 2);
  assert.equal(afterV2.history.filter((h) => h.isCurrent).length, 1);
  assert.equal(afterV2.history.find((h) => h.isCurrent).certificateNumber, "INC-2026-0002");

  // income_certificate_records tracks the current academic-year record.
  const [incRow] = await query("SELECT certificate_number, verification_status FROM scholardesk.income_certificate_records WHERE erp_student_id = 'KKWP26-CO-0412' AND academic_year = '2026-27'", []);
  assert.equal(incRow.certificate_number, "INC-2026-0002");
  assert.equal(incRow.verification_status, "pending_review");

  // Preview RBAC: owner student OK, other student 403, verifier OK.
  const ownPreview = await call(`/api/documents/upload/${up2.uploadId}/preview`, "stu-1");
  assert.equal(ownPreview.status, 200);
  assert.equal(ownPreview.headers.get("content-type"), "application/pdf");
  assert.equal(ownPreview.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await call(`/api/documents/upload/${up2.uploadId}/preview`, "stu-2")).status, 403);
  assert.equal((await call(`/api/documents/upload/${up2.uploadId}/preview`, "ver-1")).status, 200);

  // DOC-02: only admin can unlock a permanent document, and written reason is required.
  assert.equal((await call("/api/admin/students/KKWP26-CO-0412/documents/CASTE_CERT/unlock", "ver-1", {
    method: "POST", body: { reason: "Correction needed" },
  })).status, 403);
  assert.equal((await call("/api/admin/students/KKWP26-CO-0412/documents/CASTE_CERT/unlock", "admin-1", {
    method: "POST", body: { reason: "" },
  })).status, 400);
  assert.equal((await call("/api/admin/students/KKWP26-CO-0412/documents/CASTE_CERT/unlock", "admin-1", {
    method: "POST", body: { reason: "Authorised correction approved by scholarship office." },
  })).status, 200);

  // Now replacement upload succeeds after authorised unlock!
  assert.equal((await call("/api/student/documents/CASTE_CERT/upload", "stu-1", {
    method: "POST", form: makeUploadForm({ fileName: "caste-corrected.pdf", bytes: fakePdf("caste-v2") }),
  })).status, 200);
});
