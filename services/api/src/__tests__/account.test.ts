import { randomUUID } from "node:crypto";
import { beginRecovery, confirmRecovery, getRecovery, type PhotoFiles } from "@herpages/vault-archive";
import { Account, type AccountKeeper, type AccountRecord, backUp, listBackups, recoverWithWords, restoreBackup } from "@herpages/vault-backup";
import { VaultStore } from "@herpages/vault-core";
import { NodeSqliteDatabase } from "@herpages/vault-core/testing";
import { NodeAeadProvider } from "@herpages/vault-native/testing";
import { publishNotices } from "@herpages/service-db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startFileStore } from "./file-store.js";
import { startWorld, type World } from "./world.js";

/** The code the phone's account screens run, against the real API. Only the sign-in service is played. */
let world: World;
let files: Awaited<ReturnType<typeof startFileStore>>;
let apiUrl: string;
const aead = new NodeAeadProvider();
const deps = { aead, newId: () => randomUUID(), now: () => new Date() };
const SIGN_IN = "https://sign-in.example/auth/v1";

beforeAll(async () => {
  files = await startFileStore();
  world = await startWorld(undefined, files.store);
  await publishNotices(world.db);
  apiUrl = await world.app.listen({ port: 0, host: "127.0.0.1" });
}, 60_000);
afterAll(async () => {
  await world?.stop();
  await files?.stop();
});

const noPhotos: PhotoFiles = { write: async () => undefined, read: async () => { throw new Error("none"); }, remove: async () => undefined, list: async () => [] };

function memory(): AccountKeeper {
  let kept: AccountRecord | null = null;
  return { read: async () => kept, write: async (next) => { kept = next && structuredClone(next); } };
}

/** Somebody with an email address. Each call to `phone` is another phone of theirs. */
function someone() {
  const authId = randomUUID();
  const refreshes = new Set<string>();
  const seen: string[] = [];
  let life = 3600;
  let down = false;
  const tokens = async () => {
    const refresh_token = randomUUID();
    refreshes.add(refresh_token);
    return { access_token: await world.sign(authId, { expires: Math.floor(Date.now() / 1000) + life }), refresh_token };
  };
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith(SIGN_IN)) return fetch(input, init);
    if (down) throw new TypeError("no connection");
    const path = url.slice(SIGN_IN.length);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    seen.push(path);
    if (path === "/otp") return body.email.endsWith("@refused.example") ? Response.json({ error_code: "email_address_invalid" }, { status: 400 }) : Response.json({});
    if (path === "/verify") return body.token === "123456" ? Response.json(await tokens()) : Response.json({}, { status: 403 });
    if (path.startsWith("/token")) return refreshes.delete(body.refresh_token) ? Response.json(await tokens()) : Response.json({}, { status: 400 });
    return new Response(null, { status: 204 });
  };
  return {
    authId, seen,
    shortSignIns: (seconds: number) => { life = seconds; },
    endSignIns: () => refreshes.clear(),
    disconnect: (off: boolean) => { down = off; },
    phone(keeper = memory()) {
      return new Account({ settings: { apiUrl, signInUrl: SIGN_IN, publishableKey: "local" }, keeper, aead, now: deps.now, wait: async () => undefined, fetch: fetcher });
    },
    async confirmAdult() {
      const { rows } = await world.db.admin.query("select s.id from hp.policy_subjects s join hp.principals p on p.id = s.principal_id where p.auth_user_id = $1", [authId]);
      await world.db.privileged.asAssuranceAdapter((q) => q.rows("select hp.record_age_assurance($1, 'adult', $2)", [rows[0].id, `synthetic-${randomUUID()}`]));
    },
  };
}
const refusal = (work: Promise<unknown>) => work.then(() => "none", (error: { code?: string }) => error.code ?? String(error));
async function newWords(store: VaultStore) {
  const pending = await beginRecovery(store, aead, deps.newId);
  await confirmRecovery(store, pending, pending.ask.map((n) => pending.words[n - 1]!), deps.now());
  return pending.words.join(" ");
}
async function notebook() {
  const store = await VaultStore.open(new NodeSqliteDatabase(), deps);
  await store.createPage({ title: "canary", body: "", occurredOn: "2026-01-02", tags: [], isMilestone: false });
  return store;
}
async function save(account: Account, store: VaultStore) {
  return backUp(store, noPhotos, await account.service(), deps, (await account.record())!.phone!.deviceId);
}
async function restoreOn(account: Account, words: string) {
  const deviceId = await account.registerPhone();
  const [vault] = (await account.overview()).vaults;
  const service = await account.service();
  expect(await recoverWithWords(words, vault!.vault_id, deviceId, service, deps)).toBe(true);
  const [snapshot] = await listBackups(service, vault!.vault_id);
  return (await restoreBackup(service, { vaultId: vault!.vault_id, snapshot: snapshot!, key: words }, { db: new NodeSqliteDatabase(), photos: noPhotos }, deps)).store;
}

describe("an account on the phone", () => {
  it("signs in with a code, turns backup on and brings everything back on a new phone", async () => {
    const her = someone();
    const account = her.phone();
    // An address the sign-in service will not send to: she is told so, not that a code is wrong.
    expect(await refusal(account.askForCode("asha@refused.example"))).toBe("not_sent");
    await account.askForCode("asha@example.com");
    expect(await refusal(account.signIn("asha@example.com", "000000"))).toBe("bad_code");
    expect(await account.record()).toBeNull();
    await account.signIn("asha@example.com", "123456");
    const store = await notebook();
    // New words twice before backup is on: the service starts from the key number she has.
    await newWords(store);
    await newWords(store);

    // Nobody has confirmed her age yet, so nothing is agreed and nothing is made.
    let overview = await account.overview();
    expect(overview.capabilities).not.toContain("vault_backup");
    expect(await refusal(account.turnOnBackup(store, overview))).toBe("ASSURANCE_REQUIRED");
    expect((await account.overview()).vaults).toEqual([]);

    await her.confirmAdult();
    overview = await account.overview();
    expect(overview.capabilities).toContain("vault_backup");
    await account.turnOnBackup(store, overview);
    await account.turnOnBackup(store, await account.overview());
    expect((await account.overview()).phones).toHaveLength(1);
    expect(await save(account, store)).toMatchObject({ state: "saved", sequence: 1 });

    // New words, twice again, without telling the service. The next backup does.
    await newWords(store);
    const words = await newWords(store);
    expect(await save(account, store)).toMatchObject({ state: "saved", sequence: 2 });

    const other = her.phone();
    await other.signIn("asha@example.com", "123456");
    expect((await (await restoreOn(other, words)).listPages({}))[0]!.title).toBe("canary");
  });

  it("can turn backup off and on again, and lose its only phone, without being shut out", async () => {
    const her = someone();
    const account = her.phone();
    await account.signIn("a@example.com", "123456");
    await her.confirmAdult();
    const store = await notebook();
    await newWords(store);
    await account.turnOnBackup(store, await account.overview());
    await save(account, store);
    await save(account, store);
    await account.turnOffBackup(await account.overview());
    const vaultId = (await getRecovery(store))!.vaultId;
    const { rows: [job] } = await world.db.admin.query("select request_id from hp.deletion_jobs where resource_id = $1", [vaultId]);
    await world.db.worker.asWorker((q) => q.rows("select hp.process_deletion($1)", [job.request_id]));
    let overview = await account.overview();
    expect(overview).toMatchObject({ vaults: [], backupConsentId: null });

    await account.removePhone(overview.thisPhone!);
    expect(await refusal(account.overview())).toBe("UNAUTHENTICATED");
    await world.db.admin.query("update hp.principals set tokens_valid_after = now() - interval '1 minute' where auth_user_id = $1", [her.authId]);
    await account.signIn("a@example.com", "123456");
    overview = await account.overview();
    await account.turnOnBackup(store, overview);
    expect(await save(account, store)).toMatchObject({ state: "saved", sequence: 1 });
    // An old list of endings must not erase the backup she turned on again.
    expect((await world.db.admin.query("select 1 from hp.tombstones where kind = 'vault' and resource_id = $1", [vaultId])).rowCount).toBe(0);
  });

  it("renews a sign-in once for many requests, and says when it has ended", async () => {
    const her = someone();
    const account = her.phone();
    her.shortSignIns(30);
    await account.signIn("b@example.com", "123456");
    her.shortSignIns(3600);
    await Promise.all([account.overview(), account.overview()]);
    expect(her.seen.filter((path) => path.startsWith("/token"))).toHaveLength(1);

    her.shortSignIns(30);
    await account.signIn("b@example.com", "123456");
    her.disconnect(true);
    expect(await refusal(account.overview())).toBe("OFFLINE");
    // Without a connection she stays signed in.
    expect((await account.record())!.tokens).not.toBeNull();
    her.disconnect(false);
    // Ended from somewhere else: said as it is, not as a missing connection.
    her.endSignIns();
    expect(await refusal(account.overview())).toBe("UNAUTHENTICATED");
    expect((await account.record())!.tokens).toBeNull();
    await account.signIn("b@example.com", "123456");
    await account.signOut();
    expect(await account.record()).toMatchObject({ email: "b@example.com", tokens: null });
    expect(await refusal(account.overview())).toBe("UNAUTHENTICATED");
  });

  it("keeps two people on one phone apart", async () => {
    const keeper = memory();
    const phone = someone().phone(keeper);
    await phone.signIn("c@example.com", "123456");
    const first = await phone.registerPhone();
    expect(await phone.registerPhone()).toBe(first);
    await phone.signOut();
    await phone.signIn("c@example.com", "123456");
    expect(await phone.registerPhone()).toBe(first);
    // Somebody else signs in on the same phone: a new account, and new keys for it.
    await phone.signOut();
    const other = someone().phone(keeper);
    await other.signIn("d@example.com", "123456");
    expect(await keeper.read()).toMatchObject({ email: "d@example.com", phone: null });
    expect(await other.registerPhone()).not.toBe(first);
    expect(await other.exportAccount()).toContain("Your private Pages are not here");
    await other.deleteAccount();
    expect(await keeper.read()).toBeNull();
  });
});
