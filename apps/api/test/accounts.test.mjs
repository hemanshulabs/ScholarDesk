import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { postgresAccountStore } from "../src/accounts.ts";
import { authenticate } from "../src/auth.ts";
import { postgresStore } from "../src/foundation.ts";
import { handle } from "../src/handler.ts";

test("ACCESS-03 manages users, pending detection, role transitions, self-lockout, and audit history", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());

  await db.exec(await readFile(new URL("../../../packages/database/migrations/001_foundation.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../../../packages/database/migrations/002_access_audit.sql", import.meta.url), "utf8"));

  // Minimal neon_auth."user" fixture matching production Neon Auth columns.
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS neon_auth;
    CREATE TABLE neon_auth."user" (
      id text PRIMARY KEY,
      name text,
      email text,
      "createdAt" timestamptz NOT NULL DEFAULT now()
    );
  `);

  const issuer = "https://identity.example.test";
  await db.query(
    `INSERT INTO neon_auth."user" (id, name, email) VALUES
       ('admin-1', 'Admin One', 'admin@example.test'),
       ('pending-1', 'New Student', 'new.student@example.test'),
       ('staff-1', 'Desk Staff', 'staff@example.test')`,
  );
  await db.query(
    `INSERT INTO scholardesk.accounts (issuer, subject, role, enabled) VALUES
       ($1, 'admin-1', 'admin', true),
       ($1, 'staff-1', 'verifier', true)`,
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
    accountStore: postgresAccountStore(query),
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

  // Pending user gets structured 403 { status: "pending" } on /api/me and 403 on admin routes.
  const pendingMe = await call("/api/me", "pending-1");
  assert.equal(pendingMe.status, 403);
  assert.equal((await pendingMe.json()).status, "pending");
  assert.equal((await call("/api/admin/accounts", "pending-1")).status, 403);
  assert.equal((await call("/api/admin/accounts/audit", "pending-1")).status, 403);

  // Verifier (non-admin) denied on account management routes.
  assert.equal((await call("/api/admin/accounts", "staff-1")).status, 403);
  assert.equal((await call("/api/admin/accounts/pending-1", "staff-1", {
    method: "PUT", body: { role: "student", enabled: true },
  })).status, 403);

  // Admin lists all accounts: detects pending user automatically + accurate summary.
  const initialList = await (await call("/api/admin/accounts", "admin-1")).json();
  assert.deepEqual(initialList.summary, { total: 3, pending: 1, active: 2, disabled: 0 });
  assert.equal(initialList.accounts[0].subject, "pending-1");
  assert.equal(initialList.accounts[0].status, "pending");

  // Search and status filter.
  const onlyPending = await (await call("/api/admin/accounts?status=pending", "admin-1")).json();
  assert.equal(onlyPending.accounts.length, 1);
  assert.equal(onlyPending.accounts[0].email, "new.student@example.test");
  const searchStaff = await (await call("/api/admin/accounts?q=desk&role=verifier", "admin-1")).json();
  assert.equal(searchStaff.accounts.length, 1);
  assert.equal(searchStaff.accounts[0].subject, "staff-1");

  // Self-lockout prevented: admin cannot disable or demote self.
  assert.equal((await call("/api/admin/accounts/admin-1", "admin-1", {
    method: "PUT", body: { role: "admin", enabled: false },
  })).status, 409);
  assert.equal((await call("/api/admin/accounts/admin-1", "admin-1", {
    method: "PUT", body: { role: "verifier", enabled: true },
  })).status, 409);

  // Invalid role or missing boolean rejected.
  assert.equal((await call("/api/admin/accounts/pending-1", "admin-1", {
    method: "PUT", body: { role: "superadmin", enabled: true },
  })).status, 400);

  // Role transitions: pending -> student -> verifier -> hod -> admin.
  for (const nextRole of ["student", "verifier", "hod", "admin"]) {
    const res = await call("/api/admin/accounts/pending-1", "admin-1", {
      method: "PUT", body: { role: nextRole, enabled: true },
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).account.role, nextRole);
    assert.deepEqual(await (await call("/api/me", "pending-1")).json(), { role: nextRole, status: "active" });
  }

  // Disable staff-1 -> immediately loses access with { status: "disabled" }.
  const disabledRes = await call("/api/admin/accounts/staff-1", "admin-1", {
    method: "PUT", body: { role: "verifier", enabled: false },
  });
  assert.equal(disabledRes.status, 200);
  const disabledMe = await call("/api/me", "staff-1");
  assert.equal(disabledMe.status, 403);
  assert.equal((await disabledMe.json()).status, "disabled");
  assert.equal((await call("/api/admin/academic-years", "staff-1")).status, 403);

  // Re-enable staff-1 -> regains access immediately.
  assert.equal((await call("/api/admin/accounts/staff-1", "admin-1", {
    method: "PUT", body: { role: "verifier", enabled: true },
  })).status, 200);
  assert.deepEqual(await (await call("/api/me", "staff-1")).json(), { role: "verifier", status: "active" });

  // Audit history recorded every transition accurately (6 mutations above).
  const audit = await (await call("/api/admin/accounts/audit", "admin-1")).json();
  assert.equal(audit.entries.length, 6);
  assert.equal(audit.entries[0].action, "account.enabled");
  assert.equal(audit.entries[1].action, "account.disabled");
  assert.equal(audit.entries[5].action, "account.role_assigned");
  assert.equal(audit.entries[5].previousRole, null);
  assert.equal(audit.entries[5].nextRole, "student");
});
