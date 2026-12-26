import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newFamily, newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson } from "../testing/local-postgres.js";

let db: LocalPostgres;
beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
});
afterAll(() => db?.stop());

const as = (who: TestPerson, sql: string, values: unknown[] = []) => db.api.asUser(who.principal, (q) => q.rows<Record<string, any>>(sql, values));
const plan = async (who: TestPerson) => (await as(who, "select hp.my_plan() as plan"))[0]!.plan;
const pay = (who: TestPerson, kind = "personal", days = 30, reference: string = randomUUID(), grace = 14) => db.privileged.asBilling(async (q) =>
  (await q.one<{ id: string }>("select hp.record_payment($1, $2, 'play_store', $3, now() + make_interval(days => $4), $5) as id", [who.principal, kind, reference, days, grace])).id);
const GIB = 1024 ** 3;

describe("plans", () => {
  it("change limits and never what is always included", async () => {
    const who = await newPerson(db);
    const free = await plan(who);
    expect(free).toMatchObject({ plan: "free", backup_bytes: GIB, assistance_per_month: 10 });
    await pay(who);
    const paid = await plan(who);
    expect(paid).toMatchObject({ plan: "personal", backup_bytes: 10 * GIB });
    expect(paid.always_included).toEqual(free.always_included);
    expect(paid.always_included).toEqual(expect.arrayContaining(["export", "deletion", "official_help"]));
  });

  it("keep everything through a failed payment, then return to free without touching a backup", async () => {
    const who = await newPerson(db);
    const vault = randomUUID();
    const room = async () => Number((await db.admin.query("select quota_bytes from hp.vaults where vault_id = $1", [vault])).rows[0].quota_bytes);
    await db.admin.query("insert into hp.vaults (vault_id, owner_principal_id, subject_id, recovery_key) values ($1, $2, $3, $4)", [vault, who.principal, who.subject, "k".repeat(43)]);
    expect(await room()).toBe(GIB);
    const id = await pay(who);
    expect(await room()).toBe(10 * GIB);
    await db.admin.query("update hp.entitlements set paid_until = now() - interval '1 day' where id = $1", [id]);
    await db.worker.asWorker((q) => q.rows("select hp.run_plan_work()"));
    expect(await plan(who)).toMatchObject({ plan: "personal", grace_until: expect.any(String) });
    await db.admin.query("update hp.entitlements set grace_until = now(), paid_until = now() - interval '1 day' where id = $1", [id]);
    await db.worker.asWorker((q) => q.rows("select hp.run_plan_work()"));
    expect(await plan(who)).toMatchObject({ plan: "free" });
    expect(await room()).toBe(GIB);
    expect((await db.admin.query("select status from hp.vaults where vault_id = $1", [vault])).rows).toEqual([{ status: "active" }]);
  });

  it("treat a repeated or late payment message as one", async () => {
    const [who, other] = [await newPerson(db), await newPerson(db)];
    const reference = randomUUID();
    const id = await pay(who, "personal", 30, reference);
    const until = (await plan(who)).paid_until;
    expect(await pay(who, "personal", 10, reference)).toBe(id);
    expect((await plan(who)).paid_until).toBe(until);
    await expect(pay(other, "personal", 30, reference)).rejects.toMatchObject({ code: "CONFLICT" });
    await db.privileged.asBilling((q) => q.rows("select hp.record_refund('play_store', $1)", [reference]));
    expect((await plan(who)).plan).toBe("free");
    await expect(pay(who, "personal", 30, reference)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(as(who, "select hp.record_payment($1, 'personal', 'play_store', 'x', now(), 1)", [who.principal])).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("let someone pay for another person without learning anything about them", async () => {
    const [payer, holder, stranger] = [await newPerson(db), await newPerson(db), await newPerson(db)];
    const seat = await pay(payer, "family_seat");
    expect((await plan(payer)).plan).toBe("free");
    await as(payer, "select hp.offer_seat($1, $2)", [seat, holder.principal]);
    await expect(as(stranger, "select hp.answer_seat($1, true)", [seat])).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await plan(holder)).offers).toEqual([{ id: seat, plan: "family_seat" }]);
    await as(holder, "select hp.answer_seat($1, true)", [seat]);
    expect(await plan(holder)).toMatchObject({ plan: "family_seat", seat_id: seat });
    const seen = await plan(payer);
    expect(seen.paid_by_you).toEqual([{ id: seat, plan: "family_seat", in_use: true, offered: false, paid_until: expect.any(String) }]);
    expect(JSON.stringify(seen)).not.toContain(holder.principal);
    expect(await as(payer, "select id from hp.principals where id = $1", [holder.principal])).toEqual([]);
    expect(await as(payer, "select vault_id from hp.vaults")).toEqual([]);
    // The holder can leave, and the payer cannot stop them.
    await as(holder, "select hp.answer_seat($1, false)", [seat]);
    expect((await plan(holder)).plan).toBe("free");
  });
});

describe("the AI helper's permission", () => {
  const budget = (micros: number) => db.privileged.asOperator((q) => q.rows("select hp.set_assistance_budget($1)", [micros]));
  const reserve = async (who: TestPerson, about = who.subject, most = 1000) =>
    (await as(who, "select hp.reserve_assistance($1, 'explain_opportunity', 't1', 'made-up-model', $2) as id", [about, most]))[0]!.id as string;
  const agree = async (who: TestPerson) => (await as(who, "select id from hp.record_consent($1, 'adult_ai_selected', $2, $3)", [who.subject, NOTICE, who.assurance]))[0]!.id as string;

  it("is only for an adult, about themselves, who agreed", async () => {
    await budget(10_000_000);
    const who = await newPerson(db);
    await expect(reserve(who)).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
    const consent = await agree(who);
    await reserve(who);
    await as(who, "select hp.withdraw_consent($1)", [consent]);
    await expect(reserve(who)).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
    const minor = await newPerson(db, "minor");
    await expect(reserve(minor)).rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
  });

  it("refuses a guardian's request about a child, and one about nobody known", async () => {
    const { guardian, child } = await newFamily(db);
    await agree(guardian);
    await expect(reserve(guardian, child)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(reserve(guardian, randomUUID())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(guardian, "select hp.reserve_assistance(null, 'explain_opportunity', 't1', 'm', 1)")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await reserve(guardian);
  });

  it("stops at the person's monthly number, and does not count what failed", async () => {
    const who = await newPerson(db);
    await agree(who);
    for (let i = 0; i < 10; i++) await reserve(who);
    await expect(reserve(who)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    const { rows } = await db.admin.query("select id from hp.assistance_requests where principal_id = $1 limit 1", [who.principal]);
    await as(who, "select hp.send_assistance($1)", [rows[0].id]);
    await expect(as(who, "select hp.send_assistance($1)", [rows[0].id])).rejects.toMatchObject({ code: "CONFLICT" });
    await as(who, "select hp.finish_assistance($1, 'failed', 'timeout', 0, 0, 0)", [rows[0].id]);
    await reserve(who);
    await expect(as(who, "select hp.finish_assistance($1, 'answered', 'ok', 1, 1, 1)", [rows[0].id])).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("never spends more than the month's budget, even when requests arrive together", async () => {
    await db.admin.query("delete from hp.assistance_requests");
    await budget(5000);
    const people = await Promise.all(Array.from({ length: 8 }, () => newPerson(db)));
    for (const who of people) await agree(who);
    const results = await Promise.allSettled(people.map((who) => reserve(who, who.subject, 1000)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    await budget(0);
    await expect(reserve(people[0]!, people[0]!.subject, 1)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("has no column that could hold a question or an answer", async () => {
    const { rows } = await db.admin.query("select column_name from information_schema.columns where table_schema = 'hp' and table_name = 'assistance_requests' order by 1");
    expect(rows.map((r) => r.column_name)).toEqual(["consent_id", "cost_micros", "created_at", "id", "input_tokens", "model",
      "outcome_code", "output_tokens", "principal_id", "purpose", "reserved_micros", "state", "template_version"]);
  });
});
