import { randomUUID } from "node:crypto";
import { generateKeyPair } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import contract from "../../../../contracts/feature-flags.json" with { type: "json" };
import { operations } from "./contract.js";
import { startWorld, type World } from "./world.js";

let w: World;
beforeAll(async () => {
  w = await startWorld();
});
afterAll(() => w?.stop());

const fill = (path: string) => path.replace(/\{\w+\}/g, () => randomUUID());
const built = () => operations.filter((o) => w.app.hasRoute({ method: o.method as "GET", url: o.path.replace(/\{(\w+)\}/g, ":$1") }));

describe("signing in", () => {
  it("is asked for before anything else, except by the catalog and the notices", async () => {
    const open: string[] = [];
    for (const o of built()) {
      const res = await w.app.inject({ method: o.method as "GET", url: fill(o.path), headers: { "idempotency-key": randomUUID() } });
      if (res.statusCode !== 401) open.push(`${o.method} ${o.path}`);
    }
    expect(open.sort()).toEqual([
      "GET /v1/catalog/activities", "GET /v1/catalog/opportunities", "GET /v1/catalog/opportunities/{id}", "GET /v1/notices",
      "POST /v1/catalog/opportunities/{id}/reports"]);
  });

  it("comes before reading what was sent, so a stranger learns nothing from a wrong, broken or huge body", async () => {
    const send = (payload: string, headers: Record<string, string> = {}) => w.app.inject({
      method: "POST", url: "/v1/consents", payload, headers: { "content-type": "application/json", "idempotency-key": randomUUID(), ...headers } });
    for (const payload of [JSON.stringify({ subject_id: "not an id", purpose: "x" }), "{", JSON.stringify({ words: "x".repeat(70_000) })]) {
      for (const headers of [{}, { authorization: "Bearer made.up.token" }] as Record<string, string>[]) {
        const res = await send(payload, headers);
        expect(res.statusCode).toBe(401);
        expect(res.json()).not.toHaveProperty("fields");
      }
    }
    // A phone's signature without a sign-in is no sign-in.
    const phone = await w.app.inject({ method: "POST", url: "/v1/devices", headers: { "idempotency-key": randomUUID(), dpop: "made.up.proof" }, payload: {} });
    expect(phone.statusCode).toBe(401);
  });

  it("refuses tokens that are forged, expired, or made for something else", async () => {
    const { authId, token } = await w.visitor();
    const other = await generateKeyPair("ES256");
    const past = Math.floor(Date.now() / 1000) - 60;
    const unsigned = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${token.split(".")[1]}.`;
    const bad = {
      forged: await w.sign(authId, { key: other.privateKey }),
      expired: await w.sign(authId, { expires: past }),
      "another issuer": await w.sign(authId, { issuer: "https://elsewhere.example" }),
      "another audience": await w.sign(authId, { audience: "anon" }),
      "the admin role": await w.sign(authId, { claims: { role: "service_role" } }),
      anonymous: await w.sign(authId, { claims: { is_anonymous: true } }),
      unsigned,
      nonsense: "abc",
    };
    for (const [name, wrong] of Object.entries(bad)) {
      expect([name, (await w.call("GET", "/v1/me", { token: wrong })).status]).toEqual([name, 401]);
    }
  });

  it("ignores anything the person can edit about themselves", async () => {
    const teen = await w.visitor("minor");
    const boastful = await w.sign(teen.authId, { claims: { user_metadata: { role: "editor", age: 40 }, app_metadata: { role: "admin" } } });
    const me = await w.call("GET", "/v1/me", { token: boastful });
    expect(me.body).toMatchObject({ assurance_status: "minor", staff_roles: [] });
    expect((await w.call("GET", "/v1/editorial/queue", { token: boastful })).status).toBe(403);
    expect((await w.call("GET", "/v1/me/capabilities", { token: boastful })).body.capabilities).not.toContain("adult_community");
  });

  it("ends on every phone after signing out everywhere, even if a token is refreshed", async () => {
    const v = await w.visitor();
    const refreshedLater = (seconds: number) =>
      w.sign(v.authId, { ageSeconds: seconds, claims: { amr: [
        { method: "otp", timestamp: Math.floor(Date.now() / 1000) - seconds },
        { method: "token_refresh", timestamp: Math.floor(Date.now() / 1000) + 5 }] } });
    expect((await w.call("POST", "/v1/me/sign-out-everywhere", { token: v.token })).status).toBe(204);
    expect((await w.call("GET", "/v1/me", { token: v.token })).status).toBe(401);
    expect((await w.call("GET", "/v1/me", { token: await refreshedLater(30) })).status).toBe(401);
    const again = await w.sign(v.authId, { ageSeconds: -2 });
    expect((await w.call("GET", "/v1/me", { token: again })).status).toBe(200);
  });

  it("must be recent for exporting, deleting and revoking", async () => {
    const v = await w.visitor();
    const old = await w.sign(v.authId, { ageSeconds: 3600 });
    expect((await w.call("GET", "/v1/me", { token: old })).status).toBe(200);
    expect((await w.call("GET", "/v1/privacy/export", { token: old })).status).toBe(401);
    expect((await w.call("POST", "/v1/privacy/deletions", { token: old, body: { scope: "account", resource_id: v.principal } })).status).toBe(401);
    expect((await w.call("POST", `/v1/devices/${randomUUID()}/revoke`, { token: old })).status).toBe(401);
  });
});

describe("answers", () => {
  it("look the same for a record that does not exist and one that belongs to someone else", async () => {
    const [a, b] = [await w.visitor(), await w.visitor()];
    await w.db.admin.query("insert into hp.notices values ('service_account','v1',repeat('a',64),true,'synthetic test') on conflict do nothing");
    const made = await w.call("POST", "/v1/consents", { token: b.token, body: {
      subject_id: b.subject, purpose: "service_account", notice_version: "v1", assurance_reference: b.assurance } });
    expect(made.status).toBe(201);
    const theirs = await w.call("POST", `/v1/consents/${made.body.receipt_id}/withdraw`, { token: a.token });
    const missing = await w.call("POST", `/v1/consents/${randomUUID()}/withdraw`, { token: a.token });
    expect({ ...theirs.body, request_id: 0 }).toEqual({ ...missing.body, request_id: 0 });
    expect(theirs.status).toBe(missing.status);
  });

  it("name the wrong fields but never repeat what was typed", async () => {
    const v = await w.visitor();
    const res = await w.call("POST", "/v1/consents", { token: v.token, body: { subject_id: "my secret note", purpose: "x" } });
    expect(res.status).toBe(400);
    expect(res.body.fields).toContain("subject_id");
    expect(JSON.stringify(res.body)).not.toContain("secret note");
  });

  it("are the service's own for an address that is broken or far too long, with every header", async () => {
    const { token } = await w.visitor();
    const long = "a".repeat(300);
    for (const url of [`/v1/opportunities/${long}`, `/v1/vaults/${randomUUID()}/snapshots/${long}/download-grants`, "/v1/opportunities/%E0%A4%A"]) {
      for (const headers of [{}, { authorization: `Bearer ${token}` }] as Record<string, string>[]) {
        const res = await w.app.inject({ method: url.includes("grants") ? "POST" : "GET", url, headers });
        expect(res.statusCode).toBe(400);
        expect(res.json()).toEqual({ code: "VALIDATION_ERROR", message: "Some of the details are missing or not valid.", request_id: res.headers["x-request-id"] });
        expect(res.headers).toMatchObject({
          "x-content-type-options": "nosniff", "cache-control": "no-store",
          "strict-transport-security": "max-age=31536000; includeSubDomains", "content-security-policy": "default-src 'none'; frame-ancestors 'none'" });
      }
    }
  });

  it("are not kept by caches unless they are the public catalog", async () => {
    const v = await w.visitor();
    expect((await w.call("GET", "/v1/me", { token: v.token })).headers["cache-control"]).toBe("no-store");
    expect((await w.call("GET", "/v1/catalog/opportunities")).headers["cache-control"]).toMatch(/^public/);
    expect((await w.call("GET", "/v1/catalog/opportunities?limit=900")).headers["cache-control"]).toBe("no-store");
  });

  it("run a repeated command once", async () => {
    const v = await w.visitor();
    const key = randomUUID();
    const body = { name: "Made-up Trust" };
    const [one, two] = await Promise.all([
      w.call("POST", "/v1/organizations", { token: v.token, key, body }),
      w.call("POST", "/v1/organizations", { token: v.token, key, body })]);
    expect(one.body).toEqual(two.body);
    expect((await w.call("GET", "/v1/organizations", { token: v.token })).body.items).toHaveLength(1);
    expect((await w.call("POST", "/v1/organizations", { token: v.token, key, body: { name: "Another" } })).status).toBe(409);
    expect((await w.call("POST", "/v1/organizations", { token: v.token, key: null, body })).status).toBe(400);
  });

  it("refuse oversized and malformed requests", async () => {
    const v = await w.visitor();
    expect((await w.call("POST", "/v1/organizations", { token: v.token, body: { name: "x".repeat(70_000) } })).status).toBe(400);
    const broken = await w.app.inject({ method: "POST", url: "/v1/organizations", payload: "{", headers: { "content-type": "application/json", authorization: `Bearer ${v.token}` } });
    expect(broken.statusCode).toBe(400);
  });

  it("slow down someone sending too many commands", async () => {
    const v = await w.visitor();
    // More than two windows' worth, so it holds even if the clock turns over a minute midway.
    const results: number[] = [];
    for (let i = 0; i < 125; i++) results.push((await w.call("POST", `/v1/consents/${randomUUID()}/withdraw`, { token: v.token })).status);
    expect(results[0]).toBe(403);
    expect(results).toContain(429);
  });
});

describe("what is written to the log", () => {
  it("has no token, id, address, typed text or path of a person's record", async () => {
    const v = await w.visitor();
    w.logs.length = 0;
    const secret = "her-very-private-words";
    await w.call("POST", "/v1/consents", { token: v.token, body: { subject_id: secret } });
    await w.call("POST", `/v1/applications/${randomUUID()}/withdraw?note=${secret}`, { token: v.token });
    await w.call("GET", "/v1/me", { token: v.token });
    const text = w.logs.join("");
    expect(w.logs.length).toBeGreaterThanOrEqual(3);
    for (const hidden of [secret, v.token, v.principal, v.subject, v.authId, "127.0.0.1", "authorization"]) {
      expect(text).not.toContain(hidden);
    }
    expect(text).toContain("/v1/applications/:id/withdraw");
  });
});

describe("with the switches the repository really has", () => {
  let real: World;
  beforeAll(async () => {
    real = await startWorld(contract.flags);
  });
  afterAll(() => real?.stop());

  it("offers nothing that is still waiting for review", async () => {
    const token = await real.sign(randomUUID());
    expect((await real.call("POST", "/v1/me", { token })).body.code).toBe("FEATURE_DISABLED");
    expect((await real.call("GET", "/v1/catalog/opportunities")).body.code).toBe("FEATURE_DISABLED");
    for (const o of ["service_account", "child_history", "adult_ai_selected", "adult_community", "adult_safety_session"]) {
      const res = await real.call("POST", "/v1/consents", { token, body: {
        subject_id: randomUUID(), purpose: o, notice_version: "1", assurance_reference: "x" } });
      expect(res.body.code).toBe("FEATURE_DISABLED");
    }
  });

  it("does not tell a stranger which switches are on", async () => {
    for (const purpose of ["service_account", "adult_community"]) {
      const res = await real.call("POST", "/v1/consents", { body: { subject_id: randomUUID(), purpose, notice_version: "1", assurance_reference: "x" } });
      expect(res.body.code).toBe("UNAUTHENTICATED");
    }
    expect((await real.call("POST", "/v1/me")).body.code).toBe("UNAUTHENTICATED");
  });

  it("still lets an existing person leave with their data", async () => {
    const authId = randomUUID();
    const token = await real.sign(authId);
    await real.db.api.asPublic((q) => q.one("select hp.open_account($1)", [authId]));
    const me = (await real.call("GET", "/v1/me", { token })).body;
    expect((await real.call("GET", "/v1/me/capabilities", { token })).body.capabilities).toEqual([]);
    expect((await real.call("GET", "/v1/privacy/export", { token })).status).toBe(200);
    expect((await real.call("POST", "/v1/privacy/deletions", { token, body: { scope: "account", resource_id: me.id } })).status).toBe(202);
    expect((await real.call("GET", "/v1/me", { token })).status).toBe(401);
  });
});

describe("when the database is unavailable", () => {
  it("says so without details, and stays alive", async () => {
    const down = await startWorld();
    try {
      const { token } = await down.visitor();
      await down.db.api.close();
      expect((await down.call("GET", "/v1/me", { token })).body.code).toBe("DEPENDENCY_UNAVAILABLE");
      expect((await down.app.inject("/ready")).statusCode).toBe(503);
      expect((await down.app.inject("/health")).statusCode).toBe(200);
    } finally {
      // Only the API's connections were closed. The database server of this test has to go too.
      await down.stop();
    }
  });
});
