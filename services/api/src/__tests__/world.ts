import { randomUUID } from "node:crypto";
import type { AssistantProvider } from "@herpages/assistance";
import { startLocalPostgres, type LocalPostgres } from "@herpages/service-db/testing";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type CryptoKey } from "jose";
import { buildApp } from "../app.js";
import { createTokenVerifier } from "../auth.js";
import { FieldCrypto } from "../field-crypto.js";
import type { Flags } from "../http.js";
import type { ObjectStore } from "../object-store.js";
import { contractCheck } from "./contract.js";

export const WEBSITE_KEY = "website-key-made-up-for-the-tests-only";
const ISSUER = "https://sign-in.example/auth/v1";

const GATED = ["real_personal_vault", "cloud_vault_backup", "real_child_processing", "minor_participation",
  "published_catalog", "partner_applications", "adult_community", "mentor_programs", "cloud_ai_adult_selected",
  "adult_safety_sessions", "subscriptions"] as const;
const ON: Flags = Object.fromEntries(GATED.map((name) => [name, { enabled: true, gate: "test" }]));

export interface Visitor {
  principal: string;
  subject: string;
  assurance: string;
  token: string;
  authId: string;
}

export interface Call { token?: string | undefined; body?: object | undefined; key?: string | null; headers?: Record<string, string>; from?: string }

/** The real API on a real PostgreSQL. Only the sign-in provider is a stand-in. */
export async function startWorld(flags: Flags = ON, objects?: ObjectStore, assistant?: AssistantProvider) {
  const db: LocalPostgres = await startLocalPostgres();
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "test", alg: "ES256" }] });
  const logs: string[] = [];
  let people = 0;
  const app = buildApp(
    {
      db: db.api,
      flags,
      ...(objects ? { objects } : {}),
      ...(assistant ? { assistant } : {}),
      websiteKey: WEBSITE_KEY,
      fields: new FieldCrypto(new Map([[1, Buffer.alloc(32, 9)]])),
      verifyToken: createTokenVerifier({ issuer: ISSUER, audience: "authenticated", keys }),
    },
    { logTo: { write: (line) => void logs.push(line) } },
  );
  await app.ready();

  async function sign(authId: string, change: { claims?: object; ageSeconds?: number; issuer?: string; audience?: string; expires?: number; key?: CryptoKey } = {}) {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({
      role: "authenticated", aal: "aal2", is_anonymous: false, session_id: randomUUID(),
      amr: [{ method: "otp", timestamp: now - (change.ageSeconds ?? 0) }], ...change.claims,
    })
      .setProtectedHeader({ alg: "ES256", kid: "test" })
      .setSubject(authId).setIssuer(change.issuer ?? ISSUER).setAudience(change.audience ?? "authenticated")
      .setIssuedAt(now).setExpirationTime(change.expires ?? now + 3600).sign(change.key ?? privateKey);
  }

  async function call(method: "GET" | "POST" | "PUT", url: string, options: Call = {}) {
    const response = await app.inject({
      method, url, ...(options.from ? { remoteAddress: options.from } : {}),
      headers: {
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        ...(method !== "GET" && options.key !== null ? { "idempotency-key": options.key ?? randomUUID() } : {}),
        ...options.headers,
      },
      ...(options.body ? { payload: options.body } : {}),
    });
    const body = response.payload ? response.json() : null;
    // Every answer in every test has to match the published contract.
    contractCheck(method, url, response.statusCode, body);
    return { status: response.statusCode, body, headers: response.headers };
  }

  async function visitor(age: "adult" | "minor" | "unknown" = "adult"): Promise<Visitor> {
    const authId = randomUUID();
    const token = await sign(authId);
    // Everyone signs up from their own network, as opening accounts is limited per address.
    await call("POST", "/v1/me", { token, from: `10.0.${Math.floor(++people / 250)}.${people % 250}` });
    const me = (await call("GET", "/v1/me", { token })).body;
    const assurance = `synthetic-${randomUUID()}`;
    if (age !== "unknown") {
      await db.privileged.asAssuranceAdapter((q) =>
        q.rows("select hp.record_age_assurance($1, $2, $3)", [me.subject_id, age, assurance]));
    }
    return { principal: me.id, subject: me.subject_id, assurance, token, authId };
  }

  return {
    db, app, logs, call, sign, visitor,
    async stop() {
      await app.close();
      await db.stop();
    },
  };
}
export type World = Awaited<ReturnType<typeof startWorld>>;
