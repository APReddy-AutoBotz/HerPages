import { afterAll, beforeAll, expect, it } from "vitest";
import { makeStaff, newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson } from "../testing/local-postgres.js";

let db: LocalPostgres;
beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
});
afterAll(() => db?.stop());

const as = async (who: TestPerson, sql: string, values: unknown[] = []) =>
  (await db.api.asUser(who.principal, (q) => q.rows<Record<string, any>>(sql, values)))[0]!;
const TABLES = ["groups", "group_members", "posts", "blocks", "moderation_cases", "case_reports", "community_suspensions",
  "safety_contacts", "safety_sessions", "session_contacts", "entitlements"];

it("keeps taken-back words, blocks, suspensions, refunds and ended contacts as they were", async () => {
  const [ada, bea, ana, bo, cy, dee] = await Promise.all(Array.from({ length: 6 }, () => newPerson(db))) as [TestPerson, TestPerson, TestPerson, TestPerson, TestPerson, TestPerson];
  for (const m of [ada, bea]) await makeStaff(db, m, "moderator");
  await db.privileged.asOperator((q) => q.rows("select hp.set_moderation_cover(now() - interval '1 minute', now() + interval '7 days')"));
  const { id: circle } = await as(ada, "select hp.save_circle(null, $1) as id", [{ name: "Made-up", about: "For a test", rules: "Be kind to each other." }]);
  await as(ada, "select hp.set_circle_state($1, 'open')", [circle]);
  const members = [ana, bo, cy, dee];
  for (const [i, who] of members.entries()) {
    await as(who, "select id from hp.record_consent($1, 'adult_community', $2, $3)", [who.subject, NOTICE, who.assurance]);
    await as(who, "select hp.join_circle($1, $2)", [circle, `Name ${"abcd"[i]}`]);
  }
  const write = async (who: TestPerson, text: string) => (await as(who, "select id from hp.write_post($1, $2)", [circle, text])).id as string;
  const [mine, unkind, unfair] = [await write(ana, "Mine to take back"), await write(bo, "Unkind"), await write(cy, "Fine after all")];
  await as(ana, "select id from hp.record_consent($1, 'adult_safety_session', $2, $3)", [ana.subject, NOTICE, ana.assurance]);
  await db.worker.asWorker((q) => q.rows("select hp.run_safety_work()"));
  const { id: contact } = await as(ana, "select hp.invite_safety_contact($1) as id", [dee.principal]);
  await as(dee, "select hp.answer_safety_contact($1, true)", [contact]);
  await as(ana, "select hp.start_safety_session($1, 60, 15, false)", [[contact]]);
  await db.privileged.asBilling((q) => q.rows("select hp.record_payment($1, 'personal', 'invoice', 'ref', now() + interval '30 days')", [ana.principal]));

  for (const t of TABLES) await db.admin.query(`create table public.old_${t} as select * from hp.${t}`);

  // After the backup was made, everybody does something about it.
  await as(ana, "select hp.withdraw_post($1)", [mine]);
  const { member_id: boMember } = await as(ana, "select member_id from hp.read_posts($1) where id = $2", [circle, unkind]);
  await as(ana, "select hp.block_member($1)", [boMember]);
  const decide = async (post: string, action: string, days: number | null) => {
    await as(ana, "select hp.report_post($1, 'harassment')", [post]);
    const id = (await db.admin.query("select id from hp.moderation_cases where post_id = $1", [post])).rows[0].id as string;
    await as(ada, "select hp.take_case($1)", [id]);
    await as(ada, "select hp.decide_case($1, $2, 'Against the rules', $3)", [id, action, days]);
    return id;
  };
  await decide(unfair, "remove_post", null);
  const caseId = (await db.admin.query("select id from hp.moderation_cases where post_id = $1", [unfair])).rows[0].id;
  await as(cy, "select hp.appeal_case($1, 'It is fine')", [caseId]);
  await as(bea, "select hp.take_case($1)", [caseId]);
  await as(bea, "select hp.decide_appeal($1, true, 'It is')", [caseId]);
  await as(cy, "select hp.report_post($1, 'harassment')", [unkind]);
  const boCase = (await db.admin.query("select id from hp.moderation_cases where post_id = $1", [unkind])).rows[0].id;
  await as(ada, "select hp.take_case($1)", [boCase]);
  await as(ada, "select hp.decide_case($1, 'suspend', 'Against the rules', 30)", [boCase]);
  await as(dee, "select hp.leave_circle($1)", [circle]);
  const { id: session } = (await as(ana, "select hp.my_safety_session() as s")).s;
  await as(ana, "select hp.end_safety_session($1, true)", [session]);
  await as(dee, "select hp.answer_safety_contact($1, false)", [contact]);
  await db.privileged.asBilling((q) => q.rows("select hp.record_refund('invoice', 'ref')"));

  const look = async () => (await db.admin.query(
    `select (select state || ':' || coalesce(body, '') from hp.posts where id = $1) as mine, (select state from hp.posts where id = $2) as unkind,
       (select state from hp.posts where id = $3) as unfair, exists (select 1 from hp.blocks where blocker_id = $4 and blocked_id = $5) as blocked,
       hp.may_connect($5) as bo_may_return, (select state from hp.group_members where principal_id = $6) as dee,
       (select state from hp.safety_contacts where id = $7) as contact, (select ended_at is null from hp.entitlements limit 1) as paid,
       (select count(*)::int from hp.safety_sessions where state in ('active','awaiting_response','contacts_alerted')) as sessions`,
    [mine, unkind, unfair, ana.principal, bo.principal, dee.principal, contact])).rows[0];
  const now = { mine: "withdrawn:", unkind: "removed", unfair: "visible", blocked: true, bo_may_return: false, dee: "left", contact: "ended", paid: false, sessions: 0 };
  expect(await look()).toEqual(now);

  // Yesterday's rows come back the way a restore brings them, below triggers and rules.
  await db.admin.query("set session_replication_role = replica");
  for (const t of [...TABLES].reverse()) await db.admin.query(`delete from hp.${t}`);
  for (const t of TABLES) await db.admin.query(`insert into hp.${t} select * from public.old_${t}`);
  await db.admin.query("set session_replication_role = origin");
  expect(await look()).toMatchObject({ mine: "visible:Mine to take back", unkind: "visible", blocked: false, bo_may_return: true, dee: "active", contact: "accepted", paid: true, sessions: 1 });

  await db.privileged.asOperator((q) => q.rows("select hp.reapply_tombstones()"));
  expect(await look()).toEqual(now);
});
