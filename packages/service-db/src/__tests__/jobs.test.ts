import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  makeStaff, newFamily, newOrganization, newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson,
} from "../testing/local-postgres.js";

let db: LocalPostgres;
beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
});
afterAll(() => db?.stop());

const worker = <T extends object>(sql: string, values: unknown[] = []) => db.worker.asWorker((q) => q.rows<T>(sql, values));
interface Claimed { event_id: string; event_type: string; resource_ref: string; attempts: number; lease_token: string }
const claim = (n = 50, lease = 60) => worker<Claimed>("select * from hp.claim_events($1, $2)", [n, lease]);
const drain = async () => {
  for (const e of await claim()) await worker("select hp.finish_event($1, $2)", [e.event_id, e.lease_token]);
};
const emit = async () => {
  const key = `test:${randomUUID()}`;
  await db.admin.query("select hp.emit('entitlement.changed', $1, $2)", [`entitlement:${randomUUID()}`, key]);
  return key;
};
async function withPhone(person: TestPerson) {
  const { rows } = await db.admin.query(
    "insert into hp.devices (principal_id, public_key, enrollment_state, enrolled_at) values ($1, repeat('k', 44), 'active', now()) returning device_id", [person.principal]);
  const device = rows[0].device_id as string;
  await db.api.asUser(person.principal, (q) => q.rows("select hp.register_push_token($1, $2)", [device, Buffer.alloc(40)]));
  return device;
}

describe("the job queue", () => {
  it("hands each event to one worker even when several ask at once", async () => {
    await drain();
    await Promise.all(Array.from({ length: 20 }, emit));
    const batches = await Promise.all(Array.from({ length: 6 }, () => claim(5)));
    const ids = batches.flat().map((e) => e.event_id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(20);
  });

  it("gives an event back after a crash, and ignores the slow worker that lost it", async () => {
    await drain();
    await emit();
    const [first] = await claim(1, 60);
    await db.admin.query("update hp.outbox_events set lease_until = now() - interval '1 second' where event_id = $1", [first!.event_id]);
    const [second] = await claim(1, 60);
    expect(second).toMatchObject({ event_id: first!.event_id, attempts: 2 });
    expect(await worker("select hp.finish_event($1, $2) as ok", [first!.event_id, first!.lease_token])).toEqual([{ ok: false }]);
    expect(await worker("select hp.finish_event($1, $2) as ok", [second!.event_id, second!.lease_token])).toEqual([{ ok: true }]);
  });

  it("waits longer after each failure, then sets the event aside", async () => {
    await drain();
    await emit();
    const [e] = await claim(1);
    expect(await worker("select hp.fail_event($1, $2, 'TIMEOUT', 2) as s", [e!.event_id, e!.lease_token])).toEqual([{ s: "pending" }]);
    expect(await claim()).toEqual([]);
    await db.admin.query("update hp.outbox_events set next_attempt_at = now() where event_id = $1", [e!.event_id]);
    const [again] = await claim(1);
    expect(await worker("select hp.fail_event($1, $2, 'TIMEOUT', 2) as s", [again!.event_id, again!.lease_token])).toEqual([{ s: "dead" }]);
    expect((await worker<{ h: { dead: number } }>("select hp.queue_health() as h"))[0]!.h.dead).toBe(1);
  });

  it("queues the same event once", async () => {
    await drain();
    const ref = `entitlement:${randomUUID()}`;
    for (let i = 0; i < 3; i++) await db.admin.query("select hp.emit('entitlement.changed', $1, 'same-key-1')", [ref]);
    expect(await claim()).toHaveLength(1);
  });

  it("rolls the event back together with the change that caused it", async () => {
    const person = await newPerson(db);
    const c = await db.api.asUser(person.principal, (q) => q.one<{ id: string }>(
      "select id from hp.record_consent($1, 'service_account', $2, $3)", [person.subject, NOTICE, person.assurance]));
    await expect(db.api.asUser(person.principal, async (q) => {
      await q.rows("select hp.withdraw_consent($1)", [c.id]);
      throw new Error("the request failed afterwards");
    })).rejects.toThrow();
    expect((await db.admin.query("select state from hp.consents where id = $1", [c.id])).rows).toEqual([{ state: "active" }]);
    expect((await db.admin.query("select 1 from hp.outbox_events where resource_ref = $1", [`consent:${c.id}`])).rows).toEqual([]);
  });
});

describe("notifications", () => {
  const queue = (person: TestPerson, consent: string | null = null) =>
    db.admin.query("select hp.notify($1, 'account', $2, $3)", [person.principal, consent, randomUUID()]);
  const next = () => worker<{ id: string; kind: string }>("select id, kind from hp.next_notification()");

  it("have no column that could hold words", async () => {
    const { rows } = await db.admin.query("select column_name from information_schema.columns where table_schema = 'hp' and table_name = 'notifications' and data_type = 'text'");
    expect(rows.map((r) => r.column_name).sort()).toEqual(["idempotency_key", "kind", "state"]);
    const person = await newPerson(db);
    await expect(db.admin.query("select hp.notify($1, 'She wrote about her exam', null, 'key-for-leak')", [person.principal])).rejects.toThrow(/check/);
  });

  it("go to an active phone once", async () => {
    const person = await newPerson(db);
    await withPhone(person);
    await queue(person);
    expect(await next()).toMatchObject([{ kind: "account" }]);
    expect(await next()).toEqual([]);
  });

  it("are not sent to a revoked phone, a deleted account or after consent ended", async () => {
    const lost = await newPerson(db);
    const device = await withPhone(lost);
    await queue(lost);
    await db.api.asUser(lost.principal, (q) => q.rows("select hp.revoke_device($1)", [device]));

    const gone = await newPerson(db);
    await withPhone(gone);
    await queue(gone);
    await db.api.asUser(gone.principal, (q) => q.rows("select hp.request_deletion('account', $1)", [gone.principal]));

    const changedMind = await newPerson(db);
    await withPhone(changedMind);
    const c = await db.api.asUser(changedMind.principal, (q) => q.one<{ id: string }>(
      "select id from hp.record_consent($1, 'service_account', $2, $3)", [changedMind.subject, NOTICE, changedMind.assurance]));
    await queue(changedMind, c.id);
    await db.api.asUser(changedMind.principal, (q) => q.rows("select hp.withdraw_consent($1)", [c.id]));

    expect(await next()).toEqual([]);
  });
});

describe("a lost phone", () => {
  it("can be revoked only by its owner, and ends every earlier sign-in", async () => {
    const [person, stranger] = [await newPerson(db), await newPerson(db)];
    const device = await withPhone(person);
    await expect(db.api.asUser(stranger.principal, (q) => q.rows("select hp.revoke_device($1)", [device]))).rejects.toMatchObject({ code: "FORBIDDEN" });
    const before = new Date();
    await db.api.asUser(person.principal, (q) => q.rows("select hp.revoke_device($1)", [device]));
    const { rows } = await db.admin.query("select tokens_valid_after from hp.principals where id = $1", [person.principal]);
    expect(rows[0].tokens_valid_after.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
  });
});

describe("commands sent twice", () => {
  it("return the first answer, and refuse the same key for something else", async () => {
    const person = await newPerson(db);
    const run = (digest: string) => db.api.asUser(person.principal, async (q) => {
      const { earlier } = await q.one<{ earlier: unknown }>("select hp.begin_command('test', 'key-12345', $1) as earlier", [digest]);
      if (earlier) return { replay: earlier };
      await q.rows("select hp.finish_command('test', 'key-12345', '{\"n\":1}')");
      return { fresh: true };
    });
    const both = await Promise.all([run("a"), run("a")]);
    expect(both).toContainEqual({ fresh: true });
    expect(both).toContainEqual({ replay: { n: 1 } });
    await expect(run("b")).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("deletion", () => {
  const remove = (person: TestPerson, what = "account", id = person.principal) =>
    db.api.asUser(person.principal, (q) => q.one<{ request_id: string; status: string }>("select * from hp.request_deletion($1, $2)", [what, id]));
  const process = async (id: string) => (await worker<{ s: string }>("select hp.process_deletion($1) as s", [id]))[0]!.s;

  it("cannot be requested for someone else", async () => {
    const [a, b] = [await newPerson(db), await newPerson(db)];
    await expect(remove(a, "account", b.principal)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(remove(a, "application", randomUUID())).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("closes access at once, then leaves nothing that points to a person", async () => {
    const { guardian, child, evidence } = await newFamily(db);
    await db.api.asUser(guardian.principal, (q) => q.rows("select hp.record_consent($1, 'child_history', $2, $3)", [child, NOTICE, evidence]));
    await withPhone(guardian);
    const job = await remove(guardian);
    await expect(db.api.asUser(guardian.principal, (q) => q.rows("select hp.export_account()"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await process(job.request_id)).toBe("completed");
    expect(await process(job.request_id)).toBe("completed");

    const { rows: [account] } = await db.admin.query("select auth_user_id, account_status from hp.principals where id = $1", [guardian.principal]);
    expect(account).toEqual({ auth_user_id: null, account_status: "deleted" });
    for (const table of ["notification_tokens", "notifications", "idempotency_keys"]) {
      expect((await db.admin.query(`select 1 from hp.${table} where principal_id = $1`, [guardian.principal])).rows).toEqual([]);
    }
    const everything = await db.admin.query("select count(*)::int as n from hp.consents where actor_id = $1 and state = 'active'", [guardian.principal]);
    expect(everything.rows).toEqual([{ n: 0 }]);
  });

  it("waits while there is a legal hold and continues when it is lifted", async () => {
    const person = await newPerson(db);
    const { h } = await db.privileged.asOperator((q) => q.one<{ h: string }>("select hp.place_hold($1, 'court_order') as h", [`principal:${person.principal}`]));
    const job = await remove(person);
    expect(await process(job.request_id)).toBe("held");
    await db.privileged.asOperator((q) => q.rows("select hp.release_hold($1)", [h]));
    expect(await process(job.request_id)).toBe("completed");
  });

  it("stops an organization nobody owns any more", async () => {
    const org = await newOrganization(db);
    await process((await remove(org.owner)).request_id);
    const { rows } = await db.admin.query("select verification_state from hp.organizations where id = $1", [org.id]);
    expect(rows).toEqual([{ verification_state: "suspended" }]);
  });

  it("survives restoring an old backup: accounts, consent and roles stay ended", async () => {
    const { guardian, child, relationship, evidence } = await newFamily(db);
    const c = await db.api.asUser(guardian.principal, (q) => q.one<{ id: string }>(
      "select id from hp.record_consent($1, 'child_history', $2, $3)", [child, NOTICE, evidence]));
    const staff = await newPerson(db);
    const grant = await makeStaff(db, staff, "editor");

    const tables = ["principals", "policy_subjects", "relationships", "consents", "staff_roles"];
    for (const t of tables) await db.admin.query(`create table if not exists public.old_${t} as select * from hp.${t}`);

    await db.api.asUser(guardian.principal, (q) => q.rows("select hp.withdraw_consent($1)", [c.id]));
    await db.privileged.asOperator((q) => q.rows("select hp.revoke_staff_role($1)", [grant]));
    await process((await remove(guardian)).request_id);

    // Put yesterday's rows back the way a restore does, below triggers and rules.
    await db.admin.query("set session_replication_role = replica");
    for (const t of tables) {
      await db.admin.query(`delete from hp.${t} where id in (select id from public.old_${t})`);
      await db.admin.query(`insert into hp.${t} select * from public.old_${t}`);
    }
    await db.admin.query("set session_replication_role = origin");
    const states = async () => (await db.admin.query(
      `select (select account_status from hp.principals where id = $1) as account, (select state from hp.consents where id = $2) as consent,
        (select state from hp.relationships where id = $3) as relationship, (select revoked_at is null from hp.staff_roles where id = $4) as staff_active`,
      [guardian.principal, c.id, relationship, grant])).rows[0];
    expect(await states()).toEqual({ account: "active", consent: "active", relationship: "active", staff_active: true });

    await db.privileged.asOperator((q) => q.rows("select hp.reapply_tombstones()"));
    expect(await states()).toEqual({ account: "deleted", consent: "withdrawn", relationship: "revoked", staff_active: false });
  });

  it("gives a returning sign-in a new empty account, not the old one", async () => {
    const person = await newPerson(db);
    await process((await remove(person)).request_id);
    const { id } = await db.api.asPublic((q) => q.one<{ id: string }>("select hp.open_account($1) as id", [person.authId]));
    expect(id).not.toBe(person.principal);
    const { s } = await db.api.asUser(id, (q) => q.one<{ s: string }>("select assurance_status as s from hp.policy_subjects"));
    expect(s).toBe("unknown");
  });
});

describe("export", () => {
  it("contains the person's own records only", async () => {
    const [a, b] = [await newPerson(db), await newPerson(db)];
    for (const p of [a, b]) {
      await db.api.asUser(p.principal, (q) => q.rows("select hp.record_consent($1, 'service_account', $2, $3)", [p.subject, NOTICE, p.assurance]));
    }
    const { e } = await db.api.asUser(a.principal, (q) => q.one<{ e: Record<string, unknown[]> }>("select hp.export_account() as e"));
    expect(e["consents"]).toHaveLength(1);
    const text = JSON.stringify(e);
    expect(text).not.toContain(b.principal);
    expect(text).not.toContain(a.authId);
  });
});
