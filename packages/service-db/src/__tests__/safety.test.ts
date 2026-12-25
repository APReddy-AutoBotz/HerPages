import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson } from "../testing/local-postgres.js";

let db: LocalPostgres;
beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
  await work();
});
afterAll(() => db?.stop());

const as = (who: TestPerson, sql: string, values: unknown[] = [], device?: string) =>
  db.api.asUser(who.principal, (q) => q.rows<Record<string, any>>(sql, values), device);
const agree = async (who: TestPerson) => (await as(who, "select id from hp.record_consent($1, 'adult_safety_session', $2, $3)", [who.subject, NOTICE, who.assurance]))[0]!.id as string;
const pass = (minutes: number, session: string) => db.admin.query(
  `update hp.safety_sessions set started_at = started_at - make_interval(mins => $1), check_in_due = check_in_due - make_interval(mins => $1),
     ends_at = ends_at - make_interval(mins => $1) where id = $2`, [minutes, session]);
const work = () => db.worker.asWorker((q) => q.rows("select hp.run_safety_work()"));
const start = async (who: TestPerson, contacts: string[], minutes = 60, every = 15, position = true) =>
  (await as(who, "select hp.start_safety_session($1, $2, $3, $4) as id", [contacts, minutes, every, position]))[0]!.id as string;
const mine = async (who: TestPerson) => (await as(who, "select hp.my_safety_session() as s"))[0]!.s;

async function phone(who: TestPerson) {
  const [d] = await as(who, "select device_id from hp.enroll_device($1, $2)", ["p".repeat(43), randomUUID() + randomUUID()]);
  return d!.device_id as string;
}
async function pair() {
  const [owner, contact] = [await newPerson(db), await newPerson(db)];
  await agree(owner);
  const [{ id }] = await as(owner, "select hp.invite_safety_contact($1) as id", [contact.principal]) as [{ id: string }];
  await as(contact, "select hp.answer_safety_contact($1, true)", [id]);
  return { owner, contact, link: id, device: await phone(contact) };
}
const NOTE = "locked-".repeat(12);

describe("when nothing is watching for missed check-ins", () => {
  it("starts nothing new, and says so in a running check-in", async () => {
    const { owner, link } = await pair();
    await start(owner, [link]);
    expect(await mine(owner)).toMatchObject({ watched: true });
    const other = await pair();
    await db.admin.query("update hp.safety_watch set looked_at = now() - interval '3 minutes'");
    expect(await mine(owner)).toMatchObject({ watched: false });
    await expect(start(other.owner, [other.link])).rejects.toMatchObject({ code: "DEPENDENCY_UNAVAILABLE" });
    await work();
    expect(await mine(owner)).toMatchObject({ watched: true });
    await start(other.owner, [other.link]);
  });
});

describe("starting", () => {
  it("needs a confirmed adult who agreed and contacts who said yes themselves", async () => {
    const minor = await newPerson(db, "minor");
    const [owner, contact] = [await newPerson(db), await newPerson(db)];
    await expect(as(minor, "select hp.invite_safety_contact($1)", [owner.principal])).rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
    await expect(as(owner, "select hp.invite_safety_contact($1)", [contact.principal])).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
    await agree(owner);
    await expect(as(owner, "select hp.invite_safety_contact($1)", [minor.principal])).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const [link] = await as(owner, "select hp.invite_safety_contact($1) as id", [contact.principal]);
    await expect(start(owner, [link!.id])).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(as(owner, "select hp.answer_safety_contact($1, true)", [link!.id])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(contact, "select hp.answer_safety_contact($1, true)", [link!.id]);
    await start(owner, [link!.id]);
    expect(await mine(owner)).toMatchObject({ state: "active", contacts: [{ contact: link!.id, message: "not_sent" }] });
  });

  it("cannot be done by the contact, or for longer than twelve hours", async () => {
    const t = await pair();
    await expect(start(t.contact, [t.link])).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
    await agree(t.contact);
    await expect(start(t.contact, [t.link])).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(start(t.owner, [t.link], 721)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const id = await start(t.owner, [t.link]);
    for (const call of ["select hp.check_in($1)", "select hp.end_safety_session($1, true)", "select hp.alert_now($1)", "select * from hp.contact_devices($1)"]) {
      await expect(as(t.contact, call, [id])).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(start(t.owner, [t.link])).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("a missed check-in", () => {
  it("reaches the contact only after the extra five minutes, and says honestly how far it got", async () => {
    const t = await pair();
    const id = await start(t.owner, [t.link]);
    const seen = () => as(t.contact, "select * from hp.sessions_shared_with_me()", [], t.device);
    await as(t.owner, "select hp.leave_session_notes($1, $2)", [id, { [t.device]: NOTE }]);
    expect(await seen()).toEqual([]);
    await pass(16, id);
    await work();
    expect(await mine(t.owner)).toMatchObject({ state: "awaiting_response", contacts: [{ message: "not_sent" }] });
    expect(await seen()).toEqual([]);
    await pass(5, id);
    await work();
    await work();
    expect(await mine(t.owner)).toMatchObject({ state: "contacts_alerted", contacts: [{ message: "waiting" }] });
    // This contact's phone cannot get push messages, and nothing pretends that it did.
    await db.worker.asWorker((q) => q.rows("select * from hp.next_notification()"));
    expect((await mine(t.owner)).contacts[0].message).toBe("failed");
    expect(await seen()).toMatchObject([{ id, contact: t.link, sealed: NOTE, acknowledged: false }]);
    expect((await mine(t.owner)).contacts[0].message).toBe("opened");
    await as(t.contact, "select hp.acknowledge_session($1)", [id]);
    expect((await mine(t.owner)).contacts[0].message).toBe("acknowledged");
    const { rows } = await db.admin.query("select count(*)::int as n from hp.notifications where principal_id = $1 and kind = 'check_in'", [t.contact.principal]);
    expect(rows[0].n).toBe(1);
  });

  it("says accepted by the push service when that is all that is known", async () => {
    const t = await pair();
    await as(t.contact, "select hp.register_push_token($1, $2)", [t.device, Buffer.alloc(40, 1)]);
    const id = await start(t.owner, [t.link]);
    await as(t.owner, "select hp.alert_now($1)", [id]);
    const [n] = await db.worker.asWorker((q) => q.rows<{ id: string; kind: string }>("select id, kind from hp.next_notification()"));
    expect(n!.kind).toBe("check_in");
    expect((await mine(t.owner)).contacts[0].message).toBe("failed");
    await db.worker.asWorker((q) => q.rows("select hp.notification_accepted($1)", [n!.id]));
    expect((await mine(t.owner)).contacts[0].message).toBe("accepted_by_push_service");
  });

  it("is called off by a late check-in, and the contact stops seeing it", async () => {
    const t = await pair();
    const id = await start(t.owner, [t.link]);
    await pass(21, id);
    await work();
    await work();
    await as(t.owner, "select hp.check_in($1)", [id]);
    expect(await mine(t.owner)).toMatchObject({ state: "active", alerted_at: null, contacts: [{ message: "not_sent" }] });
    expect(await as(t.contact, "select * from hp.sessions_shared_with_me()", [], t.device)).toEqual([]);
    expect(await db.worker.asWorker((q) => q.rows("select * from hp.next_notification()"))).toEqual([]);
  });
});

describe("the end", () => {
  it("tells her people when the last check-in is missed, and is never called safe", async () => {
    const t = await pair();
    const id = await start(t.owner, [t.link], 60, 60);
    await as(t.owner, "select hp.leave_session_notes($1, $2)", [id, { [t.device]: NOTE }]);
    await pass(61, id);
    await work();
    expect(await mine(t.owner)).toMatchObject({ state: "awaiting_response", contacts: [{ message: "not_sent" }] });
    // Nothing more about where she is, once the time she chose is over.
    await expect(as(t.owner, "select hp.leave_session_notes($1, $2)", [id, { [t.device]: NOTE }])).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(as(t.owner, "select * from hp.contact_devices($1)", [id])).rejects.toMatchObject({ code: "CONFLICT" });
    await pass(5, id);
    await work();
    const seen = () => as(t.contact, "select * from hp.sessions_shared_with_me()", [], t.device);
    expect(await seen()).toMatchObject([{ id, sealed: NOTE }]);
    await db.admin.query("update hp.safety_sessions set alerted_at = alerted_at - interval '12 hours' where id = $1", [id]);
    // Over even before the background job notices.
    expect(await mine(t.owner)).toBeNull();
    expect(await seen()).toEqual([]);
    await work();
    const { rows } = await db.admin.query("select state, (select count(*)::int from hp.session_notes where session_id = $1) as notes from hp.safety_sessions where id = $1", [id]);
    expect(rows).toEqual([{ state: "expired", notes: 0 }]);
    await db.admin.query("update hp.safety_sessions set closed_at = now() - interval '8 days' where id = $1", [id]);
    await work();
    expect((await db.admin.query("select 1 from hp.safety_sessions where id = $1", [id])).rowCount).toBe(0);
  });

  it("comes with her last answer, a little early or late, and her people then stop seeing it", async () => {
    for (const minutes of [56, 70]) {
      const t = await pair();
      const id = await start(t.owner, [t.link], 60, 60);
      await pass(50, id);
      expect((await as(t.owner, "select hp.check_in($1) as due", [id]))[0]!.due).not.toBeNull();
      await pass(minutes - 50, id);
      await work();
      await work();
      expect((await mine(t.owner)).state).toBe(minutes < 60 ? "active" : "contacts_alerted");
      expect((await as(t.owner, "select hp.check_in($1) as due", [id]))[0]!.due).toBeNull();
      expect(await mine(t.owner)).toBeNull();
      expect(await as(t.contact, "select * from hp.sessions_shared_with_me()", [], t.device)).toEqual([]);
      expect((await db.admin.query("select state from hp.safety_sessions where id = $1", [id])).rows).toEqual([{ state: "completed" }]);
      await start(t.owner, [t.link]);
    }
  });

  it("does not alarm anybody about a check-in from long ago, after the worker stood still", async () => {
    const t = await pair();
    const id = await start(t.owner, [t.link], 60, 60);
    await pass(60 + 12 * 60, id);
    await work();
    expect((await db.admin.query("select state, alerted_at from hp.safety_sessions where id = $1", [id])).rows).toEqual([{ state: "expired", alerted_at: null }]);
  });

  it("keeps one locked note for each phone, never a track, and only for chosen contacts", async () => {
    const [t, other] = [await pair(), await pair()];
    const id = await start(t.owner, [t.link]);
    for (const note of [NOTE, NOTE + "2"]) await as(t.owner, "select hp.leave_session_notes($1, $2)", [id, { [t.device]: note }]);
    expect((await db.admin.query("select sealed from hp.session_notes where session_id = $1", [id])).rows).toEqual([{ sealed: NOTE + "2" }]);
    await expect(as(t.owner, "select hp.leave_session_notes($1, $2)", [id, { [other.device]: NOTE }])).rejects.toMatchObject({ code: "FORBIDDEN" });
    const quiet = await pair();
    const without = await start(quiet.owner, [quiet.link], 60, 15, false);
    await expect(as(quiet.owner, "select hp.leave_session_notes($1, $2)", [without, { [quiet.device]: NOTE }])).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("follows at once when either person ends it, consent is withdrawn or the account goes", async () => {
    const live = async (t: Awaited<ReturnType<typeof pair>>) => {
      const id = await start(t.owner, [t.link]);
      await as(t.owner, "select hp.leave_session_notes($1, $2)", [id, { [t.device]: NOTE }]);
      await as(t.owner, "select hp.alert_now($1)", [id]);
      return id;
    };
    const left = async (id: string) => (await db.admin.query("select 1 from hp.session_notes where session_id = $1", [id])).rowCount;
    const a = await pair();
    const first = await live(a);
    await as(a.contact, "select hp.answer_safety_contact($1, false)", [a.link]);
    expect(await left(first)).toBe(0);
    expect(await as(a.contact, "select * from hp.sessions_shared_with_me()", [], a.device)).toEqual([]);

    const b = await pair();
    const second = await live(b);
    const { rows } = await db.admin.query("select id from hp.consents where subject_id = $1 and purpose = 'adult_safety_session'", [b.owner.subject]);
    await as(b.owner, "select hp.withdraw_consent($1)", [rows[0].id]);
    expect(await mine(b.owner)).toBeNull();
    expect(await left(second)).toBe(0);

    const c = await pair();
    const third = await live(c);
    await db.admin.query("select hp.purge_account($1)", [c.owner.principal]);
    expect(await left(third)).toBe(0);
    expect(await as(c.contact, "select state from hp.safety_contacts")).toEqual([{ state: "ended" }]);
  });
});
