import { randomUUID } from "node:crypto";
import {
  newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson,
} from "@herpages/service-db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { supabaseDirectory } from "../supabase-directory.js";
import { NOTIFICATION, Worker, type WorkerServices } from "../worker.js";

let db: LocalPostgres;
let services: WorkerServices & { signIns: { remove: ReturnType<typeof vi.fn<(id: string) => Promise<void>>> } };
const sent: { token: string; message: object }[] = [];
const lines: object[] = [];
const erasedFiles: string[] = [];
const transport = { send: vi.fn(async (token: string, message: object) => void sent.push({ token, message })) };

beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
});
afterAll(() => db?.stop());
beforeEach(() => {
  sent.length = 0;
  lines.length = 0;
  erasedFiles.length = 0;
  services = {
    db: db.worker,
    signIns: { remove: vi.fn(async () => undefined) },
    push: { transport, openToken: (sealed) => sealed.toString("utf8").trim() },
    files: { remove: vi.fn(async (key: string) => void erasedFiles.push(key)) },
    log: (line) => void lines.push(line),
  };
});

const askToDelete = (p: TestPerson) =>
  db.api.asUser(p.principal, (q) => q.one<{ request_id: string }>("select request_id from hp.request_deletion('account', $1)", [p.principal]));
const statusOf = async (id: string) =>
  (await db.admin.query("select status from hp.deletion_jobs where request_id = $1", [id])).rows[0].status;
const skipWaiting = () => db.admin.query("update hp.outbox_events set next_attempt_at = now() where state = 'pending'");

async function withPhone(p: TestPerson) {
  const { rows } = await db.admin.query(
    "insert into hp.devices (principal_id, public_key, enrollment_state) values ($1, repeat('k', 44), 'active') returning device_id", [p.principal]);
  await db.api.asUser(p.principal, (q) => q.rows("select hp.register_push_token($1, $2)", [rows[0].device_id, Buffer.from(`token-of-${p.principal}`.padEnd(60))]));
}

describe("deleting an account", () => {
  it("removes the sign-in and then the records, once", async () => {
    const p = await newPerson(db);
    const { request_id } = await askToDelete(p);
    await new Worker(services).runOnce();
    expect(services.signIns.remove).toHaveBeenCalledExactlyOnceWith(p.authId);
    expect(await statusOf(request_id)).toBe("completed");
    await new Worker(services).runOnce();
    expect(services.signIns.remove).toHaveBeenCalledTimes(1);
  });

  it("keeps trying while the sign-in provider is down, and never reports it as done", async () => {
    const p = await newPerson(db);
    const { request_id } = await askToDelete(p);
    services.signIns.remove.mockRejectedValue(new Error("down"));
    const worker = new Worker(services);
    for (let i = 0; i < 12; i++) {
      await worker.runOnce();
      await skipWaiting();
    }
    expect(await statusOf(request_id)).toBe("accepted");
    expect(lines).toContainEqual(expect.objectContaining({ event: "job_failed", code: "SIGN_IN_PROVIDER", state: "pending" }));
    services.signIns.remove.mockResolvedValue(undefined);
    await skipWaiting();
    await worker.runOnce();
    expect(await statusOf(request_id)).toBe("completed");
  });

  it("does not touch the sign-in while a legal hold applies", async () => {
    const p = await newPerson(db);
    const { h } = await db.privileged.asOperator((q) => q.one<{ h: string }>("select hp.place_hold($1, 'court_order') as h", [`principal:${p.principal}`]));
    const { request_id } = await askToDelete(p);
    const worker = new Worker(services);
    await worker.runOnce();
    expect(services.signIns.remove).not.toHaveBeenCalled();
    expect(await statusOf(request_id)).toBe("held");
    await db.privileged.asOperator((q) => q.rows("select hp.release_hold($1)", [h]));
    await worker.runOnce();
    expect(await statusOf(request_id)).toBe("completed");
  });

  it("finishes when an earlier worker crashed after removing the sign-in", async () => {
    const p = await newPerson(db);
    const { request_id } = await askToDelete(p);
    await db.worker.asWorker((q) => q.rows("select * from hp.claim_events(20, 60)")); // the crashed worker
    await db.admin.query("update hp.outbox_events set lease_until = now() - interval '1 second' where state = 'leased'");
    await new Worker(services).runOnce();
    expect(await statusOf(request_id)).toBe("completed");
  });
});

describe("notifications", () => {
  const queue = (p: TestPerson, consent: string | null = null) =>
    db.admin.query("select hp.notify($1, 'account', $2, $3)", [p.principal, consent, randomUUID()]);

  it("say the same generic sentence every time", async () => {
    const p = await newPerson(db);
    await withPhone(p);
    await queue(p);
    await new Worker(services).runOnce();
    expect(sent).toEqual([{ token: `token-of-${p.principal}`, message: NOTIFICATION }]);
  });

  it("are not sent once consent was withdrawn, even if already queued", async () => {
    const p = await newPerson(db);
    await withPhone(p);
    const c = await db.api.asUser(p.principal, (q) => q.one<{ id: string }>(
      "select id from hp.record_consent($1, 'service_account', $2, $3)", [p.subject, NOTICE, p.assurance]));
    await queue(p, c.id);
    await db.api.asUser(p.principal, (q) => q.rows("select hp.withdraw_consent($1)", [c.id]));
    await new Worker(services).runOnce();
    expect(sent).toEqual([]);
  });

  it("are not repeated when the push service fails after taking one", async () => {
    const p = await newPerson(db);
    await withPhone(p);
    await queue(p);
    transport.send.mockImplementationOnce(async (token, message) => {
      sent.push({ token, message });
      throw new Error("connection lost after sending");
    });
    await new Worker(services).runOnce();
    await new Worker(services).runOnce();
    expect(sent).toHaveLength(1);
    const { rows } = await db.admin.query("select state from hp.notifications where principal_id = $1", [p.principal]);
    expect(rows).toEqual([{ state: "failed" }]);
  });

  it("stay queued, not falsely sent, when no push service is set up", async () => {
    const p = await newPerson(db);
    await withPhone(p);
    await queue(p);
    await new Worker({ ...services, push: null }).runOnce();
    const { rows } = await db.admin.query("select state from hp.notifications where principal_id = $1", [p.principal]);
    expect(rows).toEqual([{ state: "queued" }]);
  });
});

describe("the worker's log", () => {
  it("names no person or record", async () => {
    const p = await newPerson(db);
    const { request_id } = await askToDelete(p);
    services.signIns.remove.mockRejectedValue(new Error(`user ${p.authId} not reachable`));
    await new Worker(services).runOnce();
    const text = JSON.stringify(lines);
    expect(lines.length).toBeGreaterThan(0);
    for (const id of [p.authId, p.principal, p.subject, request_id]) expect(text).not.toContain(id);
  });
});

describe("the sign-in provider", () => {
  it.each([[200, true], [404, true], [401, false], [500, false]])("treats status %i as done: %s", async (status, done) => {
    const request = vi.fn(async () => new Response(null, { status }));
    const result = supabaseDirectory("https://project.example/", "secret", request as typeof fetch).remove("an-id");
    if (done) await expect(result).resolves.toBeUndefined();
    else await expect(result).rejects.toThrow();
    expect(request).toHaveBeenCalledWith("https://project.example/auth/v1/admin/users/an-id", expect.objectContaining({ method: "DELETE" }));
  });
});

describe("encrypted backups", () => {
  async function vaultWithFiles(p: TestPerson, age = "0 days") {
    const { rows: [device] } = await db.admin.query(
      "insert into hp.devices (principal_id, public_key, enrollment_state) values ($1, repeat('v', 44), 'active') returning device_id", [p.principal]);
    const { rows: [vault] } = await db.admin.query(
      "insert into hp.vaults (vault_id, owner_principal_id, subject_id, recovery_key) values ($1, $2, $3, repeat('r', 43)) returning vault_id",
      [randomUUID(), p.principal, p.subject]);
    const keys: string[] = [];
    // Five finished backups, each with a file of its own, and one file they all share.
    const shared = randomUUID();
    for (let n = 1; n <= 5; n++) {
      const snapshot = randomUUID();
      await db.admin.query(
        `insert into hp.snapshots (snapshot_id, vault_id, sequence, device_id, key_epoch, state, created_at, finalized_at)
         values ($1, $2, $3, $4, 1, 'finalized', now() - $5::interval, now())`, [snapshot, vault.vault_id, n, device.device_id, age]);
      for (const object of [randomUUID(), shared]) {
        const { rows } = await db.admin.query(
          `insert into hp.vault_objects (vault_id, object_id, ciphertext_sha256, byte_length, state, created_at)
           values ($1, $2, repeat('a', 64), 10, 'stored', now() - $3::interval) on conflict do nothing returning storage_key`, [vault.vault_id, object, age]);
        if (rows[0]) keys.push(rows[0].storage_key);
        await db.admin.query("insert into hp.snapshot_objects values ($1, $2, $3)", [snapshot, vault.vault_id, object]);
      }
      await db.admin.query("update hp.vaults set current_sequence = $2, current_snapshot_id = $3 where vault_id = $1", [vault.vault_id, n, snapshot]);
    }
    return { id: vault.vault_id as string, keys };
  }
  const waiting = async () => (await db.admin.query("select count(*)::int as n from hp.storage_erasures")).rows[0].n;

  it("are erased from storage with the account, and the list is kept until storage confirms", async () => {
    const p = await newPerson(db);
    const vault = await vaultWithFiles(p);
    await askToDelete(p);
    const down = new Worker({ ...services, files: { remove: async () => Promise.reject(new Error("down")) } });
    await down.runOnce();
    expect(await waiting()).toBe(6);
    expect((await db.admin.query("select 1 from hp.vaults where vault_id = $1", [vault.id])).rowCount).toBe(0);
    await new Worker({ ...services, files: null }).runOnce();
    expect(await waiting()).toBe(6);
    await new Worker(services).runOnce();
    expect(erasedFiles.sort()).toEqual(vault.keys.sort());
    expect(await waiting()).toBe(0);
  });

  it("can be erased without closing the account", async () => {
    const p = await newPerson(db);
    const vault = await vaultWithFiles(p);
    await db.api.asUser(p.principal, (q) => q.rows("select hp.request_deletion('vault_backup', $1)", [vault.id]));
    await new Worker(services).runOnce();
    expect(erasedFiles.sort()).toEqual(vault.keys.sort());
    expect(services.signIns.remove).not.toHaveBeenCalled();
  });

  it("lose only copies that are both old and replaced several times", async () => {
    await vaultWithFiles(await newPerson(db), "5 days");
    const old = await vaultWithFiles(await newPerson(db), "40 days");
    await new Worker(services).runOnce();
    // Of five old backups the newest three stay, and so does the file they share.
    expect(erasedFiles.sort()).toEqual([old.keys[0]!, old.keys[2]!].sort());
    const { rows } = await db.admin.query("select sequence from hp.snapshots where vault_id = $1 order by 1", [old.id]);
    expect(rows.map((r) => r.sequence)).toEqual([3, 4, 5]);
  });
});

describe("work that waits for a time", () => {
  it("tells a contact about a missed check-in, in words that give nothing away, and does not say it arrived", async () => {
    const [owner, contact] = [await newPerson(db), await newPerson(db)];
    const as = <T extends object>(who: TestPerson, sql: string, values: unknown[] = []) => db.api.asUser(who.principal, (q) => q.one<T>(sql, values));
    await as(owner, "select id from hp.record_consent($1, 'adult_safety_session', $2, $3)", [owner.subject, NOTICE, owner.assurance]);
    const { id: link } = await as<{ id: string }>(owner, "select hp.invite_safety_contact($1) as id", [contact.principal]);
    await as(contact, "select hp.answer_safety_contact($1, true)", [link]);
    await withPhone(contact);
    const worker = new Worker(services);
    await worker.runOnce();
    const { id } = await as<{ id: string }>(owner, "select hp.start_safety_session($1, 60, 10, false) as id", [[link]]);
    const reach = async () => (await as<{ s: { state: string; contacts: { message: string }[] } }>(owner, "select hp.my_safety_session() as s")).s;
    const pass = (minutes: number) => db.admin.query(
      `update hp.safety_sessions set started_at = started_at - make_interval(mins => $1), check_in_due = check_in_due - make_interval(mins => $1),
         ends_at = ends_at - make_interval(mins => $1) where id = $2`, [minutes, id]);
    await worker.runOnce();
    expect((await reach()).contacts[0]!.message).toBe("not_sent");
    for (let i = 0; i < 4 && (await reach()).state !== "contacts_alerted"; i++) {
      await pass(12);
      await worker.runOnce();
    }
    await worker.runOnce();
    expect(await reach()).toMatchObject({ state: "contacts_alerted", contacts: [{ message: "accepted_by_push_service" }] });
    const alert = sent.find((s) => s.token.startsWith(`token-of-${contact.principal}`));
    expect(alert?.message).toEqual(NOTIFICATION);
  });

  it("closes appeals that were never made and plans that ran out", async () => {
    const payer = await newPerson(db);
    await db.privileged.asBilling((q) => q.rows("select hp.record_payment($1, 'personal', 'invoice', 'made-up', now() + interval '1 day')", [payer.principal]));
    await db.admin.query("update hp.entitlements set paid_until = now() - interval '20 days', grace_until = now() - interval '1 day' where payer_id = $1", [payer.principal]);
    await new Worker(services).runOnce();
    expect((await db.admin.query("select ended_at from hp.entitlements where payer_id = $1", [payer.principal])).rows[0].ended_at).not.toBeNull();
  });
});
