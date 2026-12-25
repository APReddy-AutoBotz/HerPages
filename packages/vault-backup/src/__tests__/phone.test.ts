import { createHash, createPublicKey, randomUUID, verify } from "node:crypto";
import { NodeAeadProvider } from "@herpages/vault-native/testing";
import { describe, expect, it } from "vitest";
import {
  createPairing, createPhoneKeys, httpService, openVaultKey, pairingFromCode, pairingToCode, publicKeysOf, sealVaultKey, ServiceRefusal, signRequest,
} from "../index.js";

const aead = new NodeAeadProvider();

describe("adding a phone", () => {
  it("passes the key through a code of the size a phone camera reads easily", async () => {
    const keys = await createPhoneKeys(aead);
    const pairing = await createPairing(randomUUID(), keys, aead);
    const code = pairingToCode(pairing);
    expect(code.length).toBeLessThan(140);
    const rootKey = new Uint8Array(32).fill(9);
    const about = { vaultId: randomUUID(), keyEpoch: 3 };
    const sealed = await sealVaultKey(pairingFromCode(` ${code}\n`)!, rootKey, about);
    expect(await openVaultKey(sealed, pairing, keys, about)).toEqual(rootKey);
    // The same key never looks the same twice.
    expect(await sealVaultKey(pairing, rootKey, about)).not.toBe(sealed);
  });
});

describe("signed requests", () => {
  it("can be checked by an independent library, as RFC 9449 describes", async () => {
    const keys = await createPhoneKeys(aead);
    const proof = await signRequest(keys, aead, { method: "GET", url: "https://api.example/v1/vaults?x=1", accessToken: "token", now: new Date(1_800_000_000_000) });
    const [head, body, signature] = proof.split(".") as [string, string, string];
    const header = JSON.parse(Buffer.from(head, "base64url").toString());
    expect(header).toEqual({ alg: "EdDSA", typ: "dpop+jwt", jwk: { kty: "OKP", crv: "Ed25519", x: publicKeysOf(keys).signingKey } });
    const key = createPublicKey({ key: header.jwk, format: "jwk" });
    expect(verify(null, Buffer.from(`${head}.${body}`), key, Buffer.from(signature, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(body, "base64url").toString())).toMatchObject({
      htm: "GET", htu: "https://api.example/v1/vaults", iat: 1_800_000_000, ath: createHash("sha256").update("token").digest("base64url") });
  });
});

describe("a weak connection", () => {
  async function client(answers: (() => Response)[]) {
    const seen: Headers[] = [];
    const waits: number[] = [];
    const service = httpService({
      baseUrl: "https://api.example", keys: await createPhoneKeys(aead), aead, now: () => new Date(), accessToken: async () => "token", deviceId: () => "phone",
      wait: async (ms) => void waits.push(ms),
      fetch: async (_url, init) => {
        seen.push(new Headers(init?.headers));
        return answers.shift()!();
      },
    });
    return { service, seen, waits };
  }
  const lost = () => {
    throw new TypeError("network");
  };
  const refuse = (status: number, code: string, headers = {}) => () => Response.json({ code, message: "m" }, { status, headers });

  it("repeats the same command with a new signature, and waits as long as it is told", async () => {
    const { service, seen, waits } = await client([lost, refuse(429, "RATE_LIMITED", { "retry-after": "7" }), () => Response.json({ ok: true })]);
    expect(await service.call({ method: "POST", path: "/v1/x" })).toEqual({ ok: true });
    expect(new Set(seen.map((h) => h.get("idempotency-key"))).size).toBe(1);
    expect(new Set(seen.map((h) => h.get("dpop"))).size).toBe(3);
    expect(waits[1]).toBe(7000);
  });

  it("does not repeat a refusal, and gives up in the end", async () => {
    const refused = await client([refuse(403, "FORBIDDEN")]);
    await expect(refused.service.call({ method: "GET", path: "/v1/x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(refused.seen).toHaveLength(1);
    const offline = await client([lost, lost, lost, lost]);
    await expect(offline.service.call({ method: "GET", path: "/v1/x" })).rejects.toBeInstanceOf(ServiceRefusal);
  });
});
