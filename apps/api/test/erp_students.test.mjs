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

test("Phase 2 ERP sync prevents duplicates, enforces RBAC, links accounts uniquely, and verifies profiles", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile(new URL("../../../packages/database/migrations/001_foundation.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../../../packages/database/migrations/002_access_audit.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../../../packages/database/migrations/003_student_profiles.sql", import.meta.url), "utf8"));

  const issuer = "https://identity.example.test";
  await db.query(
    `INSERT INTO scholardesk.accounts (issuer, subject, role, enabled) VALUES
       ($1, 'admin-1', 'admin', true),
       ($1, 'ver-1', 'verifier', true),
       ($1, 'stu-1', 'student', true),
       ($1, 'stu-2', 'student', true)`,
    [issuer],
  );

  const config = {
    issuer,
    audience: "https://api.example.test",
    jwksUrl: new URL("https://identity.example.test/keys"),
    algorithm: "RS256",
    clientIds: new Set(["scholardesk-web", "scholardesk-android"]),
  };
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }] });
  const query = async (text, values) => (await db.query(text, values)).rows;
  const services = () => ({
    store: postgresStore(query),
    studentStore: postgresStudentStore(query),
    erpProvider: syntheticErpProvider,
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

  // Unauthenticated blocked.
  assert.equal((await call("/api/student/profile")).status, 401);
  assert.equal((await call("/api/staff/students")).status, 401);
  assert.equal((await call("/api/admin/erp/sync", undefined, { method: "POST" })).status, 401);

  // Only admin can run ERP sync.
  assert.equal((await call("/api/admin/erp/sync", "stu-1", { method: "POST" })).status, 403);
  assert.equal((await call("/api/admin/erp/sync", "ver-1", { method: "POST" })).status, 403);

  // Double sync is idempotent and prevents duplicates (DATA-01).
  const sync1 = await (await call("/api/admin/erp/sync", "admin-1", { method: "POST" })).json();
  assert.equal(sync1.sync.studentsSynced, 3);
  assert.equal(sync1.sync.mode, "synthetic-erp");
  await call("/api/admin/erp/sync", "admin-1", { method: "POST" });

  const list = await (await call("/api/staff/students", "ver-1")).json();
  assert.equal(list.summary.total, 3);
  assert.equal(list.students.length, 3);

  // Filter & search.
  const obc = await (await call("/api/staff/students?category=OBC&q=aarav", "ver-1")).json();
  assert.equal(obc.students.length, 1);
  assert.equal(obc.students[0].erpStudentId, "KKWP26-CO-0412");

  // Unlinked student gets structured 404 { status: "unlinked" }.
  const unlinked = await call("/api/student/profile", "stu-1");
  assert.equal(unlinked.status, 404);
  assert.equal((await unlinked.json()).status, "unlinked");

  // Student denied on staff endpoints.
  assert.equal((await call("/api/staff/students", "stu-1")).status, 403);
  assert.equal((await call("/api/staff/students/KKWP26-CO-0412", "stu-1")).status, 403);
  assert.equal((await call("/api/staff/students/KKWP26-CO-0412/verify", "stu-1", {
    method: "POST", body: { status: "verified", remarks: "self" },
  })).status, 403);

  // Admin links stu-1 to KKWP26-CO-0412; duplicate link to another student blocked with 409.
  assert.equal((await call("/api/staff/students/KKWP26-CO-0412/link", "ver-1", {
    method: "PUT", body: { accountSubject: "stu-1" },
  })).status, 403);
  assert.equal((await call("/api/staff/students/KKWP26-CO-0412/link", "admin-1", {
    method: "PUT", body: { accountSubject: "stu-1" },
  })).status, 200);
  assert.equal((await call("/api/staff/students/KKWP26-CO-0428/link", "admin-1", {
    method: "PUT", body: { accountSubject: "stu-1" },
  })).status, 409);

  // Linked student reads own profile with admission, academic records, and ERP documents.
  const myProfile = await (await call("/api/student/profile", "stu-1")).json();
  assert.equal(myProfile.profile.erpStudentId, "KKWP26-CO-0412");
  assert.equal(myProfile.profile.admissionNumber, "ADM-2024-1187");
  assert.equal(myProfile.profile.academicRecords.length, 3);
  assert.equal(myProfile.profile.documents.length, 9);
  assert.ok(myProfile.profile.documents.some((d) => d.docCode === "CASTE_CERT" && d.locked && d.verificationStatus === "verified"));

  // Flag requires remark; verify persists reviewer and timestamp.
  assert.equal((await call("/api/staff/students/KKWP26-CO-0412/verify", "ver-1", {
    method: "POST", body: { status: "flagged", remarks: "" },
  })).status, 400);
  const verified = await (await call("/api/staff/students/KKWP26-CO-0412/verify", "ver-1", {
    method: "POST", body: { status: "verified", remarks: "Category and admission details match ERP." },
  })).json();
  assert.equal(verified.profile.verificationStatus, "verified");
  assert.equal(verified.profile.verifiedBySubject, "ver-1");
  assert.ok(verified.profile.verifiedAt);

  // Sync logs recorded both syncs.
  const logs = await (await call("/api/admin/erp/sync-logs", "ver-1")).json();
  assert.equal(logs.logs.length, 2);
});
