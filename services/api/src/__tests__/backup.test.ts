import { createHash, randomUUID } from "node:crypto";
import { beginRecovery, confirmRecovery, getRecovery, PhotoVault, rootKeyOf, signRecoveryProof, wordsToSecret, type PhotoFiles } from "@herpages/vault-archive";
import {
  announceNewKeys, approvePhone, backUp, connectVault, createPairing, createPhoneKeys, enrollPhone, httpService, listBackups,
  offerTransfer, openVaultKey, pairingFromCode, pairingToCode, type PhoneKeys, publicKeysOf, receiveVaultKey, recoverWithWords, restoreBackup,
  sealVaultKey, signRequest,
} from "@herpages/vault-backup";
import { VaultStore } from "@herpages/vault-core";
import { NodeSqliteDatabase } from "@herpages/vault-core/testing";
import { NodeAeadProvider } from "@herpages/vault-native/testing";
import { NOTICE, publishNotices } from "@herpages/service-db/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { contractCheck } from "./contract.js";
import { startFileStore } from "./file-store.js";
import { startWorld, type Visitor, type World } from "./world.js";

/** Two or more phones, each running the app's own backup code, against the real API over HTTP. */
let world: World;
let files: Awaited<ReturnType<typeof startFileStore>>;
let baseUrl: string;
/** Answers that did not match the published contract. */
const broken: string[] = [];
const aead = new NodeAeadProvider();
const deps = { aead, newId: () => randomUUID(), now: () => new Date() };

beforeAll(async () => {
  files = await startFileStore();
  world = await startWorld(undefined, files.store);
  await publishNotices(world.db);
  baseUrl = await world.app.listen({ port: 0, host: "127.0.0.1" });
}, 60_000);
afterEach(() => expect(broken.splice(0)).toEqual([]));
afterAll(async () => {
  await world?.stop();
  await files?.stop();
});

class MemoryFiles implements PhotoFiles {
  readonly files = new Map<string, Uint8Array>();
  write = async (name: string, bytes: Uint8Array) => void this.files.set(name, bytes);
  async read(name: string) {
    const file = this.files.get(name);
    if (!file) throw new Error("missing");
    return file;
  }
  remove = async (name: string) => void this.files.delete(name);
  list = async () => [...this.files.keys()];
}

interface Phone {
  keys: PhoneKeys;
  id: string;
  state: string;
  service: ReturnType<typeof httpService>;
  /** Every request this phone sent, to look for things that should not be there. */
  sent: string[];
  /** Set to lose the answer to the next matching request after the service handled it. */
  loseAnswerTo: string | null;
}

async function newPhone(person: Visitor): Promise<Phone> {
  const keys = await createPhoneKeys(aead);
  const phone: Phone = { keys, id: "", state: "", sent: [], loseAnswerTo: null, service: null as never };
  phone.service = httpService({
    baseUrl, keys, aead, now: deps.now, accessToken: async () => person.token, deviceId: () => phone.id || null, wait: async () => undefined,
    fetch: async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body;
      phone.sent.push(`${url} ${JSON.stringify(init?.headers ?? {})} ${typeof body === "string" ? body : body ? Buffer.from(body as Uint8Array).toString("latin1") : ""}`);
      const response = await fetch(input, init);
      if (url.startsWith(baseUrl)) {
        const text = await response.clone().text();
        try {
          contractCheck(init?.method ?? "GET", url.slice(baseUrl.length), response.status, text ? JSON.parse(text) : null);
        } catch (error) {
          broken.push(String(error));
        }
      }
      if (phone.loseAnswerTo && url.endsWith(phone.loseAnswerTo)) {
        phone.loseAnswerTo = null;
        throw new TypeError("connection lost");
      }
      return response;
    },
  });
  const { device_id, state } = await enrollPhone(keys, phone.service);
  Object.assign(phone, { id: device_id, state });
  return phone;
}

const agree = (person: Visitor) =>
  world.call("POST", "/v1/consents", { token: person.token, body: {
    subject_id: person.subject, purpose: "encrypted_backup", notice_version: NOTICE, assurance_reference: person.assurance } });

async function newWords(store: VaultStore): Promise<string> {
  const pending = await beginRecovery(store, aead, deps.newId);
  expect(await confirmRecovery(store, pending, pending.ask.map((n) => pending.words[n - 1]!), deps.now())).toBe(true);
  return pending.words.join(" ");
}

async function newVault() {
  const store = await VaultStore.open(new NodeSqliteDatabase(), deps);
  const photos = new MemoryFiles();
  const page = await store.createPage({ title: "canary-title రైలు", body: "canary-body", occurredOn: "2026-01-02", tags: [], isMilestone: false });
  await new PhotoVault(store, photos, aead, deps.newId).add(page.id, new Uint8Array(200_000).fill(7), "image/jpeg", "canary-alt");
  const words = await newWords(store);
  const vaultId = (await getRecovery(store))!.vaultId;
  return { store, photos, words, vaultId };
}

/** A person with one phone and one finished backup. */
async function backedUp() {
  const person = await world.visitor();
  expect((await agree(person)).status).toBe(201);
  const phone = await newPhone(person);
  const vault = await newVault();
  await connectVault(vault.store, phone.service, person.subject);
  const first = await backUp(vault.store, vault.photos, phone.service, deps, phone.id);
  expect(first).toMatchObject({ state: "saved", sequence: 1 });
  return { person, phone, ...vault };
}

const restore = async (phone: Phone, vaultId: string, key: string | Uint8Array, which = 0) => {
  const snapshot = (await listBackups(phone.service, vaultId))[which]!;
  const photos = new MemoryFiles();
  const restored = await restoreBackup(phone.service, { vaultId, snapshot, key }, { db: new NodeSqliteDatabase(), photos }, deps);
  return { ...restored, photos };
};
const refusal = (work: Promise<unknown>) => work.then(() => "none", (error: { code?: string; problem?: string; name: string }) => error.code ?? error.problem ?? error.name);
const write = (store: VaultStore, title: string) => store.createPage({ title, body: "", occurredOn: "2026-01-02", tags: [], isMilestone: false });

describe("encrypted backup (TST-006, TST-009, TST-010)", () => {
  it("comes back whole on a new phone with only the account and the words", async () => {
    const { person, words, vaultId } = await backedUp();
    const fresh = await newPhone(person);
    expect(fresh.state).toBe("pending");
    expect(await refusal(listBackups(fresh.service, vaultId))).toBe("FORBIDDEN");
    const wrong = (await newVault()).words;
    expect(await refusal(recoverWithWords(wrong, vaultId, fresh.id, fresh.service, deps))).toBe("FORBIDDEN");
    // A proof made for one phone does not let in another.
    const other = await newPhone(person);
    const { secret } = wordsToSecret(words) as { secret: Uint8Array };
    const recovery_proof = signRecoveryProof(secret, { vaultId, deviceId: other.id, proofId: new Uint8Array(16).fill(3), now: new Date() });
    expect(await refusal(fresh.service.call({ method: "POST", path: `/v1/devices/${fresh.id}/recover`, body: { vault_id: vaultId, recovery_proof } }))).toBe("FORBIDDEN");
    expect(await recoverWithWords(words, vaultId, fresh.id, fresh.service, deps)).toBe(true);
    const { store, photos } = await restore(fresh, vaultId, words);
    const [page] = await store.listPages({});
    expect(page).toMatchObject({ title: "canary-title రైలు", body: "canary-body" });
    const [media] = await store.listMedia(page!.id);
    expect((await new PhotoVault(store, photos, aead, deps.newId).read(media!)).length).toBe(200_000);
    // And the new phone carries on from there.
    await write(store, "from the new phone");
    expect(await backUp(store, photos, fresh.service, deps, fresh.id)).toMatchObject({ state: "saved", sequence: 2 });
  });

  it("starts only after the person agreed and proved their recovery words", async () => {
    const person = await world.visitor();
    const phone = await newPhone(person);
    const store = await VaultStore.open(new NodeSqliteDatabase(), deps);
    await expect(connectVault(store, phone.service, person.subject)).rejects.toThrow("Recovery words");
    await newWords(store);
    expect(await refusal(connectVault(store, phone.service, person.subject))).toBe("CONSENT_REQUIRED");
    expect(await refusal(backUp(store, new MemoryFiles(), phone.service, deps, phone.id))).toBe("FORBIDDEN");
    await agree(person);
    await connectVault(store, phone.service, person.subject);
  });

  it("never sends words, keys or anything readable", async () => {
    const { phone, words, store } = await backedUp();
    const rootKey = Buffer.from(rootKeyOf((await getRecovery(store))!));
    const everything = [...phone.sent, ...[...files.files.values()].map((f) => f.toString("latin1")), ...world.logs].join("\n");
    expect(everything).not.toMatch(/canary|image\/jpeg/);
    for (const secret of [words, words.split(" ").slice(0, 3).join(" "), rootKey.toString("hex"), rootKey.toString("base64"),
      rootKey.toString("base64url"), phone.keys.signingSeedHex, phone.keys.receivingSecretHex]) expect(everything).not.toContain(secret);
    expect(files.seen.every((line) => !line.includes("Bearer"))).toBe(true);
    expect(world.logs.join("")).not.toMatch(/DPoP|dpop|X-Amz|127\.0\.0\.1:\d+\/[0-9a-f]{32}/);
  });

  it("sends a photo once, not with every backup", async () => {
    const { store, photos, phone } = await backedUp();
    await write(store, "small change");
    const second = await backUp(store, photos, phone.service, deps, phone.id);
    expect(second).toMatchObject({ state: "saved", sequence: 2 });
    expect((second as { uploadedBytes: number }).uploadedBytes).toBeLessThan(50_000);
  });

  it("finishes once when the last answer is lost, and carries on after an interruption", async () => {
    const { store, photos, phone, vaultId } = await backedUp();
    phone.loseAnswerTo = "/finalize";
    expect(await backUp(store, photos, phone.service, deps, phone.id)).toMatchObject({ state: "saved", sequence: 2 });
    for (let i = 0; i < 7; i++) {
      await expect(backUp(store, photos, { ...phone.service, put: async () => Promise.reject(new Error("switched off")) }, deps, phone.id)).rejects.toThrow("switched off");
    }
    expect(await backUp(store, photos, phone.service, deps, phone.id)).toMatchObject({ state: "saved", sequence: 3 });
    expect((await listBackups(phone.service, vaultId)).map((s) => s.sequence)).toEqual([3, 2, 1]);
  });

  it("asks for new links when they are about to end", async () => {
    const { store, photos, phone, vaultId, words } = await backedUp();
    const late = { ...deps, now: () => new Date(Date.now() + 9 * 60_000) };
    await write(store, "slow connection");
    const before = phone.sent.filter((line) => line.includes("/upload-grants")).length;
    expect(await backUp(store, photos, phone.service, late, phone.id)).toMatchObject({ state: "saved" });
    expect(phone.sent.filter((line) => line.includes("/upload-grants")).length - before).toBeGreaterThan(1);
    const [snapshot] = await listBackups(phone.service, vaultId);
    await restoreBackup(phone.service, { vaultId, snapshot: snapshot!, key: words }, { db: new NodeSqliteDatabase(), photos: new MemoryFiles() }, late);
  });

  it("is not finished when a file is missing or altered in storage", async () => {
    const { store, photos, phone, vaultId } = await backedUp();
    const damaged = { ...phone.service, put: async (url: string, bytes: Uint8Array) => phone.service.put(url, bytes.map((b, i) => (i === 40 ? b ^ 1 : b))) };
    expect(await refusal(backUp(store, photos, damaged, deps, phone.id))).toBe("INTEGRITY_FAILURE");
    expect(await refusal(backUp(store, photos, { ...phone.service, put: async () => undefined }, deps, phone.id))).toBe("INTEGRITY_FAILURE");
    expect(await listBackups(phone.service, vaultId)).toHaveLength(1);
  });

  it("refuses a file changed after it was finished, and an old backup sold as a new one", async () => {
    const { store, photos, phone, vaultId, words } = await backedUp();
    await write(store, "second");
    await backUp(store, photos, phone.service, deps, phone.id);
    const [newest, oldest] = await listBackups(phone.service, vaultId);
    const open = (snapshot: object, service = phone.service) =>
      restoreBackup(service, { vaultId, snapshot: snapshot as never, key: words }, { db: new NodeSqliteDatabase(), photos: new MemoryFiles() }, deps);
    expect(await refusal(open({ ...oldest, sequence: newest!.sequence }))).toBe("RollbackError");
    const altered = { ...phone.service, get: async (url: string) => (await phone.service.get(url)).with(60, 0) };
    expect(await refusal(open(newest!, altered))).toBe("damaged");
    // A service that also lies about what the photo should be is caught by the encrypted list.
    const photoId = [...photos.files.keys()][0]!.replace(".photo", "");
    const fake = new Uint8Array([1, 2, 3]);
    const lying = { ...phone.service,
      call: async <T>(request: Parameters<typeof phone.service.call>[0]) => {
        const answer = await phone.service.call<{ grants?: { object_id: string; url: string; ciphertext_sha256: string }[] }>(request);
        for (const grant of answer?.grants ?? []) {
          if (grant.object_id === photoId) Object.assign(grant, { url: "fake", ciphertext_sha256: createHash("sha256").update(fake).digest("hex") });
        }
        return answer as T;
      },
      get: async (url: string) => (url === "fake" ? fake : phone.service.get(url)) };
    expect(await refusal(open(newest!, lying))).toBe("damaged");
    // The service forgetting the newest backup is noticed too.
    await world.db.admin.query("update hp.vaults set current_sequence = 1 where vault_id = $1", [vaultId]);
    expect(await refusal(backUp(store, photos, phone.service, deps, phone.id))).toBe("RollbackError");
  });

  it("stops when consent is withdrawn, but what was saved can still be opened and erased", async () => {
    const { person, store, photos, phone, vaultId, words } = await backedUp();
    const { body } = await world.call("GET", "/v1/consents", { token: person.token });
    const receipt = body.items.find((c: { purpose: string; state: string }) => c.purpose === "encrypted_backup" && c.state === "active");
    await world.call("POST", `/v1/consents/${receipt.receipt_id}/withdraw`, { token: person.token });
    expect(await refusal(backUp(store, photos, phone.service, deps, phone.id))).toBe("CONSENT_REQUIRED");
    expect((await (await restore(phone, vaultId, words)).store.listPages({}))).toHaveLength(1);
    const gone = await world.call("POST", "/v1/privacy/deletions", { token: person.token, body: { scope: "vault_backup", resource_id: vaultId } });
    expect(gone.status).toBe(202);
    expect(await refusal(listBackups(phone.service, vaultId))).toBe("FORBIDDEN");
  });
});

describe("more than one phone (TST-011 to TST-014)", () => {
  /** The new phone shows a code; the trusted phone reads it. */
  async function addPhone(world_: Awaited<ReturnType<typeof backedUp>>) {
    const second = await newPhone(world_.person);
    const code = pairingToCode(await createPairing(second.id, second.keys, aead));
    const pairing = pairingFromCode(code)!;
    await approvePhone(world_.store, pairing, world_.phone.service);
    const rootKey = await receiveVaultKey(world_.vaultId, pairing, second.keys, second.service);
    return { second, pairing, rootKey, code };
  }

  it("are added by a phone that is already trusted, without the words", async () => {
    const start = await backedUp();
    const { second, rootKey, pairing } = await addPhone(start);
    const { store, photos } = await restore(second, start.vaultId, rootKey);
    expect(await store.listPages({})).toHaveLength(1);
    await write(store, "second phone");
    expect(await backUp(store, photos, second.service, deps, second.id)).toMatchObject({ state: "saved", sequence: 2 });
    // The secret on the screen never reached the service.
    expect([...start.phone.sent, ...second.sent].join("\n")).not.toContain(pairing.secret);
    // The same words still open what the second phone saved.
    expect(await (await restore(start.phone, start.vaultId, start.words)).store.listPages({})).toHaveLength(2);
  });

  it("keep both versions when two phones change things, and the person decides", async () => {
    const start = await backedUp();
    const { second, rootKey } = await addPhone(start);
    const other = await restore(second, start.vaultId, rootKey);
    await write(start.store, "on the first");
    await write(other.store, "on the second");
    expect(await backUp(start.store, start.photos, start.phone.service, deps, start.phone.id)).toMatchObject({ state: "saved", sequence: 2 });
    expect(await backUp(other.store, other.photos, second.service, deps, second.id)).toEqual({ state: "conflict", kept: false });
    expect(await backUp(other.store, other.photos, second.service, deps, second.id, { afterOtherPhone: true })).toMatchObject({ state: "saved", sequence: 3 });
    const titles = async (which: number) => (await (await restore(second, start.vaultId, rootKey, which)).store.listPages({})).map((p) => p.title);
    expect(await titles(0)).toContain("on the second");
    expect(await titles(1)).toContain("on the first");
  });

  it("keep the loser of a race as a second copy", async () => {
    const start = await backedUp();
    const { second, rootKey } = await addPhone(start);
    const other = await restore(second, start.vaultId, rootKey);
    await write(other.store, "slower phone");
    // The first phone finishes a whole backup while the second is still uploading.
    let raced = false;
    const slow = { ...second.service, put: async (url: string, bytes: Uint8Array) => {
      if (!raced) {
        raced = true;
        expect(await backUp(start.store, start.photos, start.phone.service, deps, start.phone.id)).toMatchObject({ sequence: 2 });
      }
      return second.service.put(url, bytes);
    } };
    expect(await backUp(other.store, other.photos, slow, deps, second.id)).toEqual({ state: "conflict", kept: true });
    const all = await listBackups(second.service, start.vaultId);
    expect(all.map((s) => s.state).sort()).toEqual(["conflict", "finalized", "finalized"]);
    const loser = all.findIndex((s) => s.state === "conflict");
    expect((await (await restore(second, start.vaultId, rootKey, loser)).store.listPages({})).map((p) => p.title)).toContain("slower phone");
  });

  it("lose access when lost, and cannot open anything made after the keys change", async () => {
    const start = await backedUp();
    const { second, rootKey, pairing } = await addPhone(start);
    const { token } = start.person;
    expect((await world.call("POST", `/v1/devices/${second.id}/revoke`, { token })).status).toBe(202);
    // Losing a phone ends every sign-in, so the person signs in again.
    start.person.token = await world.sign(start.person.authId, { claims: { amr: [{ method: "otp", timestamp: Math.floor(Date.now() / 1000) + 1 }] } });
    expect(await refusal(listBackups(second.service, start.vaultId))).toBe("FORBIDDEN");
    const newer = await newWords(start.store);
    await announceNewKeys(start.store, start.phone.service);
    expect(await backUp(start.store, start.photos, start.phone.service, deps, start.phone.id)).toMatchObject({ state: "saved", sequence: 2 });
    // Even with a copy of the files, the old key and the old words are no use.
    expect(await refusal(restore(start.phone, start.vaultId, rootKey))).toBe("damaged");
    expect(await refusal(restore(start.phone, start.vaultId, start.words))).toBe("wrong_words");
    expect(await (await restore(start.phone, start.vaultId, newer)).store.listPages({})).toHaveLength(1);
    expect(await refusal(approvePhone(start.store, pairing, start.phone.service))).toBe("FORBIDDEN");
  });

  it("have to be approved again after the keys change", async () => {
    const start = await backedUp();
    const { second, pairing } = await addPhone(start);
    const [snapshot] = await listBackups(second.service, start.vaultId);
    await newWords(start.store);
    await announceNewKeys(start.store, start.phone.service);
    expect(await refusal(listBackups(second.service, start.vaultId))).toBe("FORBIDDEN");
    // Asking for a file it already knew about does not get around that.
    const path = `/v1/vaults/${start.vaultId}/snapshots/${snapshot!.snapshot_id}/download-grants`;
    expect(await refusal(second.service.call({ method: "POST", path }))).toBe("FORBIDDEN");
    await approvePhone(start.store, pairing, start.phone.service);
    expect(await listBackups(second.service, start.vaultId)).toHaveLength(1);
  });

  it("notice a service that swaps the key it was given or invents one", async () => {
    const start = await backedUp();
    const { second, pairing } = await addPhone(start);
    // Someone running the service knows every public key, but never saw the screen.
    const guessed = { ...pairing, secret: Buffer.alloc(32, 1).toString("base64url") };
    const invented = await sealVaultKey(guessed, new Uint8Array(32).fill(1), { vaultId: start.vaultId, keyEpoch: 1 });
    await expect(openVaultKey(invented, pairing, second.keys, { vaultId: start.vaultId, keyEpoch: 1 })).rejects.toThrow();
    const real = await sealVaultKey(pairing, new Uint8Array(32).fill(2), { vaultId: start.vaultId, keyEpoch: 1 });
    await expect(openVaultKey(real, pairing, second.keys, { vaultId: start.vaultId, keyEpoch: 2 })).rejects.toThrow();
    await expect(openVaultKey(real, pairing, second.keys, { vaultId: randomUUID(), keyEpoch: 1 })).rejects.toThrow();
    await expect(openVaultKey(real, pairing, await createPhoneKeys(aead), { vaultId: start.vaultId, keyEpoch: 1 })).rejects.toThrow();
    expect(pairingFromCode(pairingToCode(pairing))).toEqual(pairing);
    for (const bad of ["", "HP1", "https://example.com", pairingToCode(pairing).replace("HP1", "HP2"), `${pairingToCode(pairing)}.x`]) expect(pairingFromCode(bad)).toBeNull();
  });
});

describe("a stolen sign-in (TST-055)", () => {
  it("opens no backup without the phone, and a copied request does not work twice", async () => {
    const { person, phone, vaultId } = await backedUp();
    const path = `/v1/vaults/${vaultId}/snapshots`;
    const url = `${baseUrl}${path}`;
    const ask = (headers: Record<string, string>, token = person.token) => world.call("GET", path, { token, headers }).then((r) => r.status);
    const proof = (change: Partial<Parameters<typeof signRequest>[2]> = {}, keys = phone.keys) =>
      signRequest(keys, aead, { method: "GET", url, accessToken: person.token, now: new Date(), ...change });
    const mine = { "x-device-id": phone.id };
    const good = await proof();
    expect(await ask({ ...mine, dpop: good })).toBe(200);
    expect(await ask({ ...mine, dpop: good })).toBe(403);
    expect(await ask({})).toBe(403);
    expect(await ask(mine)).toBe(403);
    expect(await ask({ dpop: await proof() })).toBe(403);
    expect(await ask({ ...mine, dpop: await proof({}, await createPhoneKeys(aead)) })).toBe(403);
    expect(await ask({ ...mine, dpop: await proof({ method: "POST" }) })).toBe(403);
    expect(await ask({ ...mine, dpop: await proof({ url: `${baseUrl}/v1/vaults/${randomUUID()}/snapshots` }) })).toBe(403);
    expect(await ask({ ...mine, dpop: await proof({ now: new Date(Date.now() - 10 * 60_000) }) })).toBe(403);
    expect(await ask({ ...mine, dpop: await proof({ accessToken: "another" }) })).toBe(403);
  });

  it("does not reach another person's vault, even from that person's own approved phone", async () => {
    const mine = await backedUp();
    const theirs = await backedUp();
    expect(await refusal(listBackups(theirs.phone.service, mine.vaultId))).toBe("FORBIDDEN");
    expect(await refusal(receiveVaultKey(mine.vaultId, await createPairing(theirs.phone.id, theirs.phone.keys, aead), theirs.phone.keys, theirs.phone.service))).toBe("FORBIDDEN");
    expect(await refusal(recoverWithWords(mine.words, mine.vaultId, theirs.phone.id, theirs.phone.service, deps))).toBe("FORBIDDEN");
    expect((await world.call("GET", "/v1/vaults", { token: theirs.person.token })).body.items.map((v: { vault_id: string }) => v.vault_id)).toEqual([theirs.vaultId]);
    // A different account's phone id with their own signature.
    const path = `/v1/vaults/${mine.vaultId}/snapshots`;
    const dpop = await signRequest(theirs.phone.keys, aead, { method: "GET", url: `${baseUrl}${path}`, accessToken: theirs.person.token, now: new Date() });
    expect((await world.call("GET", path, { token: theirs.person.token, headers: { "x-device-id": mine.phone.id, dpop } })).status).toBe(403);
  });

  it("cannot register a phone with a key it does not hold", async () => {
    const person = await world.visitor();
    const real = publicKeysOf(await createPhoneKeys(aead));
    const dpop = await signRequest(await createPhoneKeys(aead), aead, { method: "POST", url: `${baseUrl}/v1/devices`, accessToken: person.token, now: new Date() });
    const answer = await world.call("POST", "/v1/devices", { token: person.token, headers: { dpop }, body: { receiving_key: real.receivingKey, signing_key: real.signingKey } });
    expect(answer.status).toBe(403);
  });
});

describe("turning 18 (TST-020)", () => {
  async function family() {
    const guardian = await world.visitor();
    const { body: made } = await world.call("POST", "/v1/relationships", { token: guardian.token });
    const { rows: [link] } = await world.db.admin.query("select subject_id from hp.relationships where id = $1", [made.id]);
    const child = link.subject_id as string;
    const evidence = `synthetic-${randomUUID()}`;
    await world.db.privileged.asAssuranceAdapter(async (q) => {
      await q.rows("select hp.record_age_assurance($1, 'minor', $2)", [child, `synthetic-${randomUUID()}`]);
      await q.rows("select hp.verify_guardianship($1, true, $2)", [made.id, evidence]);
    });
    const consent = await world.call("POST", "/v1/consents", { token: guardian.token, body: {
      subject_id: child, purpose: "encrypted_backup", notice_version: NOTICE, assurance_reference: evidence } });
    expect(consent.status).toBe(201);
    const phone = await newPhone(guardian);
    const vault = await newVault();
    await connectVault(vault.store, phone.service, child);
    await backUp(vault.store, vault.photos, phone.service, deps, phone.id);
    return { guardian, child, phone, ...vault };
  }
  async function comeOfAge(child: string) {
    await world.db.admin.query("update hp.policy_subjects set next_transition_at = now() - interval '1 minute' where id = $1", [child]);
    await world.db.worker.asWorker((q) => q.rows("select hp.begin_due_transitions()"));
    const adult = await world.visitor();
    await agree(adult);
    await world.db.privileged.asAssuranceAdapter((q) =>
      q.rows("select hp.confirm_independent_adult($1, $2, $3)", [child, adult.principal, `synthetic-${randomUUID()}`]));
    return adult;
  }

  it("hands the history to the adult and leaves the guardian with no access", async () => {
    const start = await family();
    const adult = await comeOfAge(start.child);
    // The guardian's access already stopped, before anyone did anything.
    expect(await refusal(backUp(start.store, start.photos, start.phone.service, deps, start.phone.id))).toBe("FORBIDDEN");
    const theirs = await newPhone(adult);
    // Only she learns which backup it is, and nothing of it can be read before the key was passed on.
    const waiting = async (who: { token: string }) => (await world.call("GET", "/v1/transitions", { token: who.token })).body.items[0].vault_to_take_over;
    expect((await world.call("GET", "/v1/transitions", { token: adult.token })).body.items[0].you_take_over).toBe(true);
    expect((await world.call("GET", "/v1/transitions", { token: start.guardian.token })).body.items[0].you_take_over).toBe(false);
    expect(await waiting(adult)).toBe(start.vaultId);
    expect(await waiting(start.guardian)).toBeNull();
    expect(await refusal(listBackups(theirs.service, start.vaultId))).toBe("FORBIDDEN");
    const pairing = await createPairing(theirs.id, theirs.keys, aead);
    await offerTransfer(start.store, pairing, start.phone.service);
    const rootKey = await receiveVaultKey(start.vaultId, pairing, theirs.keys, theirs.service);
    // She opens everything first and takes over last, so an interruption in between loses nothing.
    const { store, photos } = await restore(theirs, start.vaultId, rootKey);
    await theirs.service.call({ method: "POST", path: `/v1/vaults/${start.vaultId}/transfer/accept` });
    expect(await refusal(listBackups(start.phone.service, start.vaultId))).toBe("FORBIDDEN");
    expect((await world.call("GET", "/v1/vaults", { token: start.guardian.token })).body.items).toEqual([]);

    expect(await store.listPages({})).toHaveLength(1);
    // New words first, so the ones the guardian knows open nothing from now on.
    expect(await backUp(store, photos, theirs.service, deps, theirs.id)).toEqual({ state: "needs_new_keys" });
    const words = await newWords(store);
    await announceNewKeys(store, theirs.service);
    await write(store, "my own page");
    expect(await backUp(store, photos, theirs.service, deps, theirs.id)).toMatchObject({ state: "saved", sequence: 2 });
    expect(await refusal(restore(theirs, start.vaultId, start.words))).toBe("wrong_words");
    expect(await (await restore(theirs, start.vaultId, words)).store.listPages({})).toHaveLength(2);
  });

  it("stops when either person objects, and cannot go to anyone else", async () => {
    const start = await family();
    const adult = await comeOfAge(start.child);
    const stranger = await newPhone(await world.visitor());
    expect(await refusal(offerTransfer(start.store, await createPairing(stranger.id, stranger.keys, aead), start.phone.service))).toBe("FORBIDDEN");
    const theirs = await newPhone(adult);
    await offerTransfer(start.store, await createPairing(theirs.id, theirs.keys, aead), start.phone.service);
    const { body } = await world.call("GET", "/v1/transitions", { token: start.guardian.token });
    expect((await world.call("POST", `/v1/transitions/${body.items[0].id}/dispute`, { token: start.guardian.token })).status).toBe(204);
    expect(await refusal(theirs.service.call({ method: "POST", path: `/v1/vaults/${start.vaultId}/transfer/accept` }))).toBe("FORBIDDEN");
    expect(await refusal(theirs.service.call({ method: "GET", path: `/v1/vaults/${start.vaultId}/key` }))).toBe("FORBIDDEN");
    expect(await refusal(listBackups(theirs.service, start.vaultId))).toBe("FORBIDDEN");
  });
});

it("stores nothing under a name that could be linked to the vault", async () => {
  const { vaultId, person } = await backedUp();
  for (const key of files.files.keys()) expect([vaultId, person.principal, person.subject]).not.toContain(key);
  const { rows } = await world.db.admin.query("select object_id, storage_key, ciphertext_sha256 from hp.vault_objects where vault_id = $1", [vaultId]);
  for (const row of rows) {
    expect(row.storage_key).not.toBe(row.object_id);
    expect(createHash("sha256").update(files.files.get(row.storage_key)!).digest("hex")).toBe(row.ciphertext_sha256);
  }
});
