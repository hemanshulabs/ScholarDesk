import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { authenticate } from "../src/auth.ts";
import { postgresStore } from "../src/foundation.ts";
import { handle } from "../src/handler.ts";

test("foundation authorises academic-year changes and preserves database state", async (t) => {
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
       ($1, 'a', 'admin', true), ($1, 's', 'student', true),
       ($1, 'v', 'verifier', true), ($1, 'h', 'hod', true), ($1, 'd', 'admin', false)`,
    [config.issuer],
  );
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const publicJwk = await exportJWK(publicKey);
  const keys = createLocalJWKSet({ keys: [{ ...publicJwk, kid: "test", alg: "RS256" }] });
  const store = postgresStore(async (text, values) => (await db.query(text, values)).rows);
  const services = () => ({ store, authenticate: (request) => authenticate(request, config, keys) });

  function token(subject, {
    audience = config.audience, issuer = config.issuer, expiry = "5m", typ = "at+jwt",
    signer = privateKey, algorithm = config.algorithm,
    client = "scholardesk-web", claims = {},
  } = {}) {
    return new SignJWT({ role: "admin", ...(client ? { azp: client } : {}), ...claims })
      .setProtectedHeader({ alg: algorithm, kid: "test", typ })
      .setSubject(subject)
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt()
      .setExpirationTime(expiry)
      .sign(signer);
  }

  async function call(path, bearer, { method = "GET", body, rawBody, createOnly } = {}) {
    const headers = new Headers();
    if (bearer) headers.set("Authorization", `Bearer ${await bearer}`);
    if (body || rawBody) headers.set("Content-Type", "application/json");
    if (createOnly) headers.set("If-None-Match", "*");
    return handle(
      new Request(`https://api.example.test${path}`, {
        method, headers, body: rawBody ?? (body ? JSON.stringify(body) : undefined),
      }),
      services,
    );
  }

  const years = "/api/admin/academic-years";
  const range = { startsOn: "2026-07-01", endsOn: "2027-06-30" };
  const changes = { method: "PUT", body: range };

  assert.equal((await call("/api/me")).status, 401);
  assert.equal((await call("/api/me", "not-a-jwt")).status, 401);
  const { privateKey: unrelatedKey } = await generateKeyPair("RS256");
  for (const badToken of [
    token("a", { audience: "unrelated-api" }),
    token("a", { issuer: "https://unrelated.example.test" }),
    token("a", { expiry: 1 }),
    token("a", { typ: "JWT" }),
    token("a", { client: "" }),
    token("a", { claims: { client_id: "scholardesk-android" } }),
    token("a", { claims: { client_id: null } }),
    token("a", { client: "", claims: { client_id: "unknown" } }),
    token("a", { client: "unregistered-client" }),
    token("a", { claims: { cnf: { jkt: "fixture-proof-key" } } }),
    token("a", { signer: unrelatedKey }),
  ]) assert.equal((await call("/api/me", badToken)).status, 401);

  assert.deepEqual(await (await call("/api/me", token("s", { client: "scholardesk-android" }))).json(), { role: "student", status: "active" });

  const android = token("s", { client: "", claims: { client_id: "scholardesk-android" } });
  assert.deepEqual(await (await call("/api/me", android)).json(), { role: "student", status: "active" });
  assert.equal((await call(years, android)).status, 403);

  const edKeys = await generateKeyPair("EdDSA");
  const jwks = createLocalJWKSet({ keys: [{ ...await exportJWK(edKeys.publicKey), kid: "test", alg: "EdDSA" }] });
  const edToken = await token("s", { signer: edKeys.privateKey, algorithm: "EdDSA" });
  const edRequest = new Request("https://api.example.test/api/me", {
    headers: { Authorization: `Bearer ${edToken}` },
  });
  assert.deepEqual(
    await authenticate(edRequest, { ...config, algorithm: "EdDSA" }, jwks),
    { issuer: config.issuer, subject: "s" },
  );
  assert.equal(await authenticate(edRequest, config, jwks), null);

  for (const subject of ["d", "unregistered"]) {
    assert.equal((await call("/api/me", token(subject))).status, 403);
  }
  for (const [subject, role] of [["s", "student"], ["v", "verifier"], ["h", "hod"]]) {
    const bearer = token(subject);
    assert.deepEqual(await (await call("/api/me", bearer)).json(), { role, status: "active" });
    assert.equal((await call(years, bearer)).status, 403);
    assert.equal((await call(`${years}/2026`, bearer, changes)).status, 403);
  }

  const admin = token("a");
  assert.deepEqual(await (await call("/api/me", admin)).json(), { role: "admin", status: "active" });
  assert.deepEqual(await (await call(years, admin)).json(), { years: [] });
  for (const body of [
    { ...range, startsOn: "2026-02-30" },
    { ...range, startsOn: "2025-07-01" },
    { ...range, endsOn: "2026-01-01" },
  ]) assert.equal((await call(`${years}/2026`, admin, { method: "PUT", body })).status, 400);
  assert.equal((await call(`${years}/2026`, admin, { method: "PUT", rawBody: "{" })).status, 400);
  assert.equal((await call(`${years}/2026`, admin, { method: "PUT", rawBody: " ".repeat(4097) })).status, 400);
  assert.deepEqual(await (await call(years, admin)).json(), { years: [] });

  const created = await call(`${years}/2026`, admin, changes);
  assert.equal(created.status, 200);
  assert.deepEqual(await created.json(), { year: { startYear: 2026, ...range } });
  const revised = { ...range, endsOn: "2027-07-02" };
  assert.equal((await call(`${years}/2026`, admin, { method: "PUT", body: revised, createOnly: true })).status, 412);
  assert.deepEqual(await (await call(years, admin)).json(), { years: [{ startYear: 2026, ...range }] });
  assert.equal((await call(`${years}/2026`, admin, { method: "PUT", body: revised })).status, 200);
  assert.deepEqual(await (await call(years, admin)).json(), { years: [{ startYear: 2026, ...revised }] });

  await db.query("UPDATE scholardesk.accounts SET enabled = false WHERE subject = $1", ["a"]);
  assert.equal((await call(years, admin)).status, 403);
  assert.equal((await handle(new Request("https://api.example.test/api/me"), () => null)).status, 503);
  assert.equal((await handle(new Request("https://api.example.test/api/health"), () => null)).status, 200);
});
