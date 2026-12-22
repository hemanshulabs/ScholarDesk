import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { authenticate } from "../src/auth.ts";
import { parseAndValidateStudentsCsv } from "../src/erp/import.ts";
import { postgresStudentStore } from "../src/erp/store.ts";
import { postgresStore } from "../src/foundation.ts";
import { handle } from "../src/handler.ts";

test("ERP-01A/B CSV import, dry-run validation, manual entry, email linking, and RBAC", async (t) => {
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

  // Minimal mock of neon_auth."user" for email-based linking tests.
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS neon_auth;
    CREATE TABLE IF NOT EXISTS neon_auth."user" (
      id text PRIMARY KEY,
      name text,
      email text UNIQUE NOT NULL,
      "createdAt" timestamptz DEFAULT now()
    );
  `);

  const issuer = "https://identity.example.test";
  await db.query(
    `INSERT INTO neon_auth."user" (id, name, email) VALUES
       ('stu-uuid-1', 'Priya Nair', 'priya@example.edu'),
       ('stu-uuid-2', 'Kabir Joshi', 'kabir@example.edu')`,
  );
  await db.query(
    `INSERT INTO scholardesk.accounts (issuer, subject, role, enabled) VALUES
       ($1, 'admin-1', 'admin', true),
       ($1, 'ver-1', 'verifier', true),
       ($1, 'stu-uuid-1', 'student', true),
       ($1, 'stu-uuid-2', 'student', true)`,
    [issuer],
  );

  const query = async (text, values) => (await db.query(text, values)).rows;
  const studentStore = postgresStudentStore(query);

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
    erpProvider: null, // Simulate production ERP_MODE=college-erp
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

  async function call(path, sub, { method = "POST", body } = {}) {
    return handle(
      new Request(`https://api.example.test${path}`, {
        method,
        headers: { Authorization: `Bearer ${await token(sub)}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      }),
      services,
      false,
    );
  }

  // Unit check RFC-4180 CSV parser: BOM, CRLF, quoted commas, duplicate detection, invalid category.
  const badParsed = parseAndValidateStudentsCsv(
    '\uFEFFerpStudentId,fullName,admissionNumber,admissionYear,course,department,academicYear,yearOfStudy,category,familyIncome\r\n' +
    'KKWP-1,"Nair, Priya",ADM-1,2026,Diploma,CO,2026-27,FY,OBC,"1,50,000"\r\n' +
    'KKWP-1,Duplicate ID,ADM-2,2026,Diploma,CO,2026-27,FY,OBC,120000\r\n' +
    'KKWP-3,Bad Cat,ADM-3,2026,Diploma,CO,2026-27,FY,INVALID,100000\r\n',
  );
  assert.equal(badParsed.valid.length, 1);
  assert.equal(badParsed.valid[0].fullName, "Nair, Priya");
  assert.equal(badParsed.valid[0].familyIncome, 150000);
  assert.equal(badParsed.errors.length, 2);

  // RBAC: student and verifier blocked from Option A (CSV import) and Option B (manual entry).
  assert.equal((await call("/api/admin/students", "stu-uuid-1", { body: {} })).status, 403);
  assert.equal((await call("/api/admin/students", "ver-1", { body: {} })).status, 403);
  assert.equal((await call("/api/admin/students/import", "ver-1", { body: { csv: "" } })).status, 403);
  // Production ERP_MODE=college-erp rejects synthetic sync cleanly.
  assert.equal((await call("/api/admin/erp/sync", "admin-1")).status, 503);

  // Option B: Manual student entry + email linking + duplicate admission_number protection.
  const manualRes = await call("/api/admin/students", "admin-1", {
    body: {
      erpStudentId: "KKWP26-CO-0001",
      fullName: "Priya Nair",
      admissionNumber: "ADM-2026-0001",
      admissionYear: 2026,
      course: "Diploma in Computer Engineering",
      department: "Computer Engineering",
      academicYear: "2026-27",
      yearOfStudy: "FY",
      category: "OBC",
      familyIncome: 195000,
      gender: "girl",
      email: "priya@example.edu",
      accountEmail: "priya@example.edu",
      academicRecords: [{ academicYear: "2026-27", semester: "Sem I", examName: "FY Winter 2026", percentage: 88.2, resultStatus: "Pass" }],
    },
  });
  assert.equal(manualRes.status, 200);
  const manualBody = await manualRes.json();
  assert.equal(manualBody.linked, true);
  assert.equal(manualBody.profile.source, "manual-entry");

  // Duplicate admissionNumber for different ERP ID rejected with 409.
  assert.equal((await call("/api/admin/students", "admin-1", {
    body: {
      erpStudentId: "KKWP26-CO-9999",
      fullName: "Other Student",
      admissionNumber: "ADM-2026-0001",
      admissionYear: 2026,
      course: "Diploma",
      department: "CO",
      academicYear: "2026-27",
      yearOfStudy: "FY",
      category: "OPEN",
      familyIncome: 100000,
    },
  })).status, 409);

  // Option A: Dry-run writes 0 rows, catches DB admission_number conflict.
  const csv = [
    "erpStudentId,fullName,admissionNumber,admissionYear,course,department,academicYear,yearOfStudy,category,familyIncome,email",
    'KKWP26-ME-0002,"Kabir Joshi",ADM-2026-0002,2026,"Diploma in Mechanical Engineering","Mechanical Engineering",2026-27,FY,SC,140000,kabir@example.edu',
    "KKWP26-ME-0003,No Auth Email,ADM-2026-0003,2026,Diploma,ME,2026-27,FY,OPEN,300000,missing@example.edu",
    "KKWP26-ME-0004,Dup Adm,ADM-2026-0001,2026,Diploma,ME,2026-27,FY,OPEN,300000,",
  ].join("\n");

  const dryRes = await (await call("/api/admin/students/import", "admin-1", {
    body: { csv, dryRun: true, autoLinkByEmail: true },
  })).json();
  assert.equal(dryRes.dryRun, true);
  assert.equal(dryRes.validCount, 2);
  assert.equal(dryRes.errorCount, 1);
  assert.equal((await query("SELECT count(*)::int AS c FROM scholardesk.students", []))[0].c, 1);

  // Commit CSV import: saves both valid rows, auto-links kabir@example.edu, leaves missing@example.edu unlinked.
  const liveRes = await (await call("/api/admin/students/import", "admin-1", {
    body: { csv, dryRun: false, autoLinkByEmail: true },
  })).json();
  assert.equal(liveRes.importedCount, 2);
  assert.equal(liveRes.linkedCount, 1);
  assert.equal((await query("SELECT count(*)::int AS c FROM scholardesk.students", []))[0].c, 3);
  assert.equal(liveRes.syncLog.mode, "college-csv");

  // Linked student can immediately fetch their real profile.
  const kabirProfile = await call("/api/student/profile", "stu-uuid-2", { method: "GET" });
  assert.equal(kabirProfile.status, 200);
  assert.equal((await kabirProfile.json()).profile.erpStudentId, "KKWP26-ME-0002");

  // Email-based relink endpoint returns 404 for unknown email.
  assert.equal((await call("/api/staff/students/KKWP26-ME-0003/link", "admin-1", {
    method: "PUT", body: { accountEmail: "nobody@example.edu" },
  })).status, 404);
});
