import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  makeStaff, newOrganization, newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson,
} from "../testing/local-postgres.js";

let db: LocalPostgres;
let ada: TestPerson;
let bea: TestPerson;
let circle: string;
const as = <T>(who: TestPerson, sql: string, values: unknown[] = []) => db.api.asUser(who.principal, (q) => q.rows<T & Record<string, any>>(sql, values));
const one = async (who: TestPerson, sql: string, values: unknown[] = []) => (await as(who, sql, values))[0]!;

const agree = (who: TestPerson) => one(who, "select id from hp.record_consent($1, 'adult_community', $2, $3)", [who.subject, NOTICE, who.assurance]);
const join = async (who: TestPerson, alias: string, into = circle) => (await one(who, "select hp.join_circle($1, $2) as id", [into, alias])).id as string;
const write = (who: TestPerson, text: string, reply: string | null = null, into = circle) =>
  one(who, "select * from hp.write_post($1, $2, $3)", [into, text, reply]);
const read = (who: TestPerson, into = circle) => as(who, "select * from hp.read_posts($1)", [into]);
const cover = (days = 7) => db.privileged.asOperator((q) =>
  q.rows("select hp.set_moderation_cover(now() - interval '1 minute', now() + make_interval(days => $1))", [days]));
const newCircle = async (name: string) => {
  const { id } = await one(ada, "select hp.save_circle(null, $1) as id",
    [{ name, about: "A made-up circle for tests", rules: "Be kind. Keep other people's stories here." }]);
  await as(ada, "select hp.set_circle_state($1, 'open')", [id]);
  return id as string;
};
let n = 0;
const member = async (into = circle) => {
  const who = await newPerson(db);
  await agree(who);
  return { who, alias: `Made-up ${++n}`, id: await join(who, `Made-up ${n}`, into) };
};
const take = async (moderator: TestPerson, post: string) => {
  const { rows } = await db.admin.query("select id from hp.moderation_cases where post_id = $1 order by opened_at desc", [post]);
  await as(moderator, "select hp.take_case($1)", [rows[0].id]);
  return rows[0].id as string;
};

beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
  [ada, bea] = [await newPerson(db), await newPerson(db)];
  await makeStaff(db, ada, "moderator");
  await makeStaff(db, bea, "moderator");
  await cover();
  circle = await newCircle("Starting again");
});
afterAll(() => db?.stop());

describe("getting into a circle", () => {
  it("is for confirmed adults who agreed, whatever anything else says", async () => {
    for (const age of ["minor", "unknown"] as const) {
      const who = await newPerson(db, age);
      await expect(join(who, "Someone")).rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
      await expect(agree(who)).rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
      expect(await as(who, "select id from hp.groups")).toEqual([]);
      await expect(read(who)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    const adult = await newPerson(db);
    await expect(join(adult, "Someone")).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
    await agree(adult);
    await join(adult, "Someone");
    expect(await as(adult, "select id from hp.groups")).toEqual([{ id: circle }]);
  });

  it("shows a chosen name and never an account code", async () => {
    const [a, b] = [await member(), await member()];
    await write(a.who, "Hello from a made-up person");
    const [post] = await read(b.who);
    expect(post).toMatchObject({ alias: a.alias, body: "Hello from a made-up person", mine: false });
    expect(JSON.stringify(post)).not.toContain(a.who.principal);
    expect(await as(b.who, "select id from hp.group_members")).toEqual([{ id: b.id }]);
    await expect(join((await member()).who, a.alias)).rejects.toMatchObject({ code: "CONFLICT" });
    for (const table of ["posts", "blocks", "moderation_cases", "case_reports", "community_suspensions"]) {
      await expect(as(ada, `select * from hp.${table}`)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("closes to new posts the moment nobody is watching", async () => {
    const a = await member();
    await write(a.who, "While watched");
    await db.privileged.asOperator((q) => q.rows("select hp.end_moderation_cover()"));
    await expect(write(a.who, "Nobody is watching")).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await read(a.who)).length).toBeGreaterThan(0);
    await cover();
    const { rows } = await db.admin.query("update hp.staff_roles set expires_at = now() where principal_id = $1 returning id", [bea.principal]);
    await expect(write(a.who, "Only one moderator")).rejects.toMatchObject({ code: "CONFLICT" });
    await db.admin.query("update hp.staff_roles set expires_at = now() + interval '30 days' where id = $1", [rows[0].id]);
    await write(a.who, "Watched again");
  });

  it("ends everywhere when consent is withdrawn, the age check changes or the account goes", async () => {
    const endings: ((who: TestPerson, consent: string) => Promise<unknown>)[] = [
      (who, consent) => as(who, "select hp.withdraw_consent($1)", [consent]),
      (who) => db.privileged.asAssuranceAdapter((q) => q.rows("select hp.record_age_assurance($1, 'disputed', 'synthetic-dispute')", [who.subject])),
      (who) => db.admin.query("select hp.purge_account($1)", [who.principal]),
    ];
    const reader = await member();
    for (const end of endings) {
      const who = await newPerson(db);
      const consent = await agree(who);
      await join(who, `Leaving ${++n}`);
      const { id } = await write(who, "Words that should go too");
      await end(who, consent.id);
      expect((await read(reader.who)).find((p) => p.id === id)).toBeUndefined();
      const { rows } = await db.admin.query("select p.body, m.state from hp.posts p join hp.group_members m on m.id = p.member_id where p.id = $1", [id]);
      expect(rows).toEqual([{ body: null, state: "left" }]);
    }
  });
});

describe("contact details", () => {
  it.each([
    "Write to me at someone@example.com", "Call 98765 43210", "my number is ౯౮౭౬౫౪౩౨౧౦", "nine eight seven six five four three two",
    "Find me on Insta gram", "I am on instagram as asha", "look at www.example.org/x", "asha dot com is my site", "chat on Whats App",
  ])("are held for a person to look at: %s", async (text) => {
    const [a, b] = [await member(), await member()];
    const { id, state } = await write(a.who, text);
    expect(state).toBe("held");
    expect((await read(b.who)).some((p) => p.id === id)).toBe(false);
    expect((await read(a.who)).find((p) => p.id === id)).toMatchObject({ mine: true });
  });

  it("cannot catch every hint, which is why anyone can report", async () => {
    const [a, b] = [await member(), await member()];
    const { id, state } = await write(a.who, "You know the photo app. Same name there.");
    expect(state).toBe("visible");
    await as(b.who, "select hp.report_post($1, 'other')", [id]);
  });

  it("leaves ordinary sentences alone", async () => {
    const a = await member();
    for (const text of ["I was born in 1968 and started again at 57.", "Two or three of us walk 10 000 steps.", "The course cost 12,500 rupees in 2024."]) {
      expect((await write(a.who, text)).state).toBe("visible");
    }
  });
});

describe("blocking and reporting", () => {
  it("makes two people invisible to each other, in both directions, until it is undone", async () => {
    const [a, b, c] = [await member(), await member(), await member()];
    const post = await write(a.who, "From A");
    await write(b.who, "From B");
    await as(b.who, "select hp.block_member($1)", [a.id]);
    const names = async (who: TestPerson) => (await read(who)).map((p) => p.alias);
    expect(await names(b.who)).not.toContain(a.alias);
    expect(await names(a.who)).not.toContain(b.alias);
    expect(await names(c.who)).toEqual(expect.arrayContaining([a.alias, b.alias]));
    await expect(write(b.who, "Answering", post.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await as(b.who, "select alias from hp.my_blocks()")).toEqual([{ alias: a.alias }]);
    // The blocked person is told nothing.
    expect(await as(a.who, "select * from hp.my_blocks()")).toEqual([]);
    await as(b.who, "select hp.unblock_member($1)", [a.id]);
    expect(await names(b.who)).toContain(a.alias);
  });

  it("keeps who reported from the reported person and from the moderator", async () => {
    const [a, b] = [await member(), await member()];
    const { id } = await write(a.who, "Something unkind");
    await as(b.who, "select hp.report_post($1, 'harassment')", [id]);
    await as(b.who, "select hp.report_post($1, 'harassment')", [id]);
    const kase = await take(ada, id);
    const { file } = await one(ada, "select hp.read_case($1) as file", [kase]);
    expect(file).toMatchObject({ evidence: "Something unkind", reports: { harassment: 1 }, alias: a.alias });
    await as(ada, "select hp.decide_case($1, 'remove_post', 'Unkind to another person')", [kase]);
    const mine = await as(a.who, "select * from hp.decisions_about_me()");
    expect(mine).toMatchObject([{ your_words: "Something unkind", action: "remove_post", reason: "Unkind to another person" }]);
    for (const text of [JSON.stringify(file), JSON.stringify(mine)]) {
      for (const secret of [b.who.principal, b.alias, b.id]) expect(text).not.toContain(secret);
    }
    expect(await as(b.who, "select category, looked_at from hp.my_reports()")).toEqual([{ category: "harassment", looked_at: true }]);
    expect((await read(b.who)).some((p) => p.id === id)).toBe(false);
  });

  it("hides an urgent matter at once and puts it first", async () => {
    const [a, b, outsider] = [await member(), await member(), await newPerson(db)];
    const { id } = await write(a.who, "A made-up threat");
    await expect(as(outsider, "select hp.report_post($1, 'threat')", [id])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(a.who, "select hp.report_post($1, 'threat')", [id])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(b.who, "select hp.report_post($1, 'threat')", [id]);
    expect((await read(b.who)).some((p) => p.id === id)).toBe(false);
    const [first] = await as(ada, "select category, urgent from hp.moderation_queue()");
    expect(first).toEqual({ category: "threat", urgent: true });
    // Taking the words back does not take the evidence away.
    await as(a.who, "select hp.withdraw_post($1)", [id]);
    const { file } = await one(ada, "select hp.read_case($1) as file", [await take(ada, id)]);
    expect(file.evidence).toBe("A made-up threat");
  });
});

describe("moderation", () => {
  it("shows a case only to the one person handling it, never to someone involved", async () => {
    const reporter = await member();
    const mod = await newPerson(db);
    await makeStaff(db, mod, "moderator");
    await agree(mod);
    await join(mod, `Moderator ${++n}`);
    const own = await write(mod, "A moderator's own words");
    await as(reporter.who, "select hp.report_post($1, 'other')", [own.id]);
    await expect(take(mod, own.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const kase = await take(ada, own.id);
    await expect(as(bea, "select hp.read_case($1)", [kase])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(bea, "select hp.take_case($1)", [kase])).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(as(bea, "select hp.decide_case($1, 'no_action', 'Looks fine')", [kase])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(reporter.who, "select * from hp.moderation_queue()")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(ada, "select hp.decide_case($1, 'remove_post', '')", [kase])).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await as(ada, "select hp.decide_case($1, 'no_action', 'Within the rules')", [kase]);
    const { rows } = await db.admin.query("select action_code, result from hp.audit_events where resource_ref = $1 order by occurred_at", [`case:${kase}`]);
    expect(rows).toEqual([{ action_code: "case.taken", result: "ok" }, { action_code: "case.decided", result: "no_action" }]);
  });

  it("lets a suspended person appeal, to somebody else, and puts things right when they win", async () => {
    const [a, b] = [await member(), await member()];
    const { id } = await write(a.who, "Misread as a scam");
    await as(b.who, "select hp.report_post($1, 'scam')", [id]);
    const kase = await take(ada, id);
    await as(ada, "select hp.decide_case($1, 'suspend', 'Looks like a scam', 30)", [kase]);
    await expect(read(a.who)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(join(a.who, "Another name")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(b.who, "select hp.appeal_case($1, 'Not mine')", [kase])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(a.who, "select hp.appeal_case($1, 'It was a joke between friends')", [kase]);
    await expect(as(a.who, "select hp.appeal_case($1, 'Again')", [kase])).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(as(ada, "select hp.take_case($1)", [kase])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await as(bea, "select hp.take_case($1)", [kase]);
    await as(bea, "select hp.decide_appeal($1, true, 'It was a joke')", [kase]);
    expect((await read(a.who)).some((p) => p.id === id)).toBe(true);
    expect(await as(a.who, "select state, appeal_outcome, appeal_reason from hp.decisions_about_me()"))
      .toEqual([{ state: "closed", appeal_outcome: "overturned", appeal_reason: "It was a joke" }]);
  });

  it("keeps evidence for its period and no longer, unless it was escalated", async () => {
    const [a, b] = [await member(), await member()];
    const cases: string[] = [];
    for (const text of ["Ordinary", "Escalated"]) {
      const { id } = await write(a.who, text);
      await as(b.who, "select hp.report_post($1, 'other')", [id]);
      cases.push(await take(ada, id));
    }
    await as(ada, "select hp.escalate_case($1)", [cases[1]]);
    for (const kase of cases) await as(ada, "select hp.decide_case($1, 'remove_post', 'Test')", [kase]);
    await db.admin.query("update hp.moderation_cases set appeal_until = now() where id = any($1)", [cases]);
    await db.worker.asWorker((q) => q.rows("select hp.run_community_work()"));
    await expect(as(a.who, "select hp.appeal_case($1, 'Too late')", [cases[0]])).rejects.toMatchObject({ code: "CONFLICT" });
    await db.admin.query("update hp.moderation_cases set closed_at = now() - interval '181 days' where id = any($1)", [cases]);
    await db.worker.asWorker((q) => q.rows("select hp.run_community_work()"));
    const { rows } = await db.admin.query("select evidence from hp.moderation_cases where id = any($1) order by opened_at", [cases]);
    expect(rows).toEqual([{ evidence: null }, { evidence: "Escalated" }]);
  });
});

describe("mentoring", () => {
  const program = { title: "Made-up mentoring", scope: "Finding a first job after a long break", boundaries: "Only in this circle. No money, no visits.", weeks: 6 };
  async function setUp(places = 1) {
    const org = await newOrganization(db);
    const { id } = await one(org.owner, "select hp.save_mentor_program($1, null, $2) as id", [org.id, program]);
    await as(org.owner, "select hp.set_mentor_program_state($1, 'open')", [id]);
    const mentor = await newPerson(db);
    await agree(mentor);
    const { id: mentorId } = await one(mentor, "select hp.offer_mentoring($1, 'Guide', 'Twenty years in offices', $2) as id", [id, places]);
    return { org, program: id as string, mentor, mentorId: mentorId as string };
  }
  const checks = JSON.stringify([{ what: "references", on: "2026-01-10" }]);
  const ask = async (who: TestPerson, mentorId: string) => (await one(who, "select hp.request_mentorship($1, 'Learner') as id", [mentorId])).id as string;

  it("says what was checked and by whom, never that someone is safe", async () => {
    const t = await setUp();
    const mentee = await member();
    const listed = () => as(mentee.who, "select * from hp.mentors_in($1)", [t.program]);
    expect(await listed()).toEqual([]);
    await expect(as(t.mentor, "select hp.accept_mentor($1, $2)", [t.mentorId, checks])).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(t.org.owner, "select hp.accept_mentor($1, $2)", [t.mentorId, JSON.stringify([{ what: "is_safe", on: "2026-01-10" }])])).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(as(t.org.owner, "select hp.accept_mentor($1, $2)", [t.mentorId, JSON.stringify([{ what: "training", on: "2099-01-10" }])])).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await as(t.org.owner, "select hp.accept_mentor($1, $2)", [t.mentorId, checks]);
    expect(await listed()).toMatchObject([{ alias: "Guide", checks: JSON.parse(checks), checked_by: "Made-up Foundation", places_left: 1 }]);
    await expect(as(await newPerson(db, "minor"), "select * from hp.mentors_in($1)", [t.program])).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("opens one bounded circle of two that ends on time, and the organization cannot read it", async () => {
    const t = await setUp();
    await as(t.org.owner, "select hp.accept_mentor($1, $2)", [t.mentorId, checks]);
    const [one1, two] = [await member(), await member()];
    const [first, second] = [await ask(one1.who, t.mentorId), await ask(two.who, t.mentorId)];
    await expect(as(one1.who, "select hp.answer_mentorship($1, true)", [first])).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { room } = await one(t.mentor, "select hp.answer_mentorship($1, true) as room", [first]);
    await expect(as(t.mentor, "select hp.answer_mentorship($1, true)", [second])).rejects.toMatchObject({ code: "CONFLICT" });
    await write(t.mentor, "Welcome", null, room);
    expect((await write(one1.who, "Ring me on 9876543210", null, room)).state).toBe("held");
    for (const other of [t.org.owner, two.who]) await expect(read(other, room)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(join(two.who, "Intruder", room)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.admin.query("update hp.mentorships set ends_at = now() where id = $1", [first]);
    await db.worker.asWorker((q) => q.rows("select hp.run_community_work()"));
    await expect(write(t.mentor, "One more thing", null, room)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("ends at once when either person blocks the other", async () => {
    const t = await setUp();
    await as(t.org.owner, "select hp.accept_mentor($1, $2)", [t.mentorId, checks]);
    const mentee = await member();
    const { room } = await one(t.mentor, "select hp.answer_mentorship($1, true) as room", [await ask(mentee.who, t.mentorId)]);
    await write(t.mentor, "Something uncomfortable", null, room);
    const [post] = await read(mentee.who, room);
    await as(mentee.who, "select hp.block_member($1)", [post!.member_id]);
    await expect(write(t.mentor, "Why did you leave?", null, room)).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Still reportable afterwards.
    await as(mentee.who, "select hp.report_post($1, 'harassment')", [post!.id]);
    expect((await as(mentee.who, "select state from hp.mentorships"))).toEqual([{ state: "ended" }]);
    await expect(ask(mentee.who, t.mentorId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
