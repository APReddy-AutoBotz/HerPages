import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  newFamily, newOrganization, newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson,
} from "../testing/local-postgres.js";

let db: LocalPostgres;
let org: { id: string; owner: TestPerson };
let other: { id: string; owner: TestPerson };
beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
  [org, other] = [await newOrganization(db), await newOrganization(db)];
});
afterAll(() => db?.stop());

const sealed = Buffer.alloc(40, 7).toString("base64");
const answers = { display_name: sealed, statement: sealed };

async function openProgram(owner = org) {
  const { id } = await db.api.asUser(owner.owner.principal, (q) => q.one<{ id: string }>(
    "select id from hp.save_program($1, null, $2)", [owner.id, { title: "Made-up program", allowed_fields: ["display_name", "statement"] }]));
  await db.api.asUser(owner.owner.principal, (q) => q.rows("select hp.set_program_state($1, 'open')", [id]));
  return id;
}
const agree = (who: TestPerson, subject: string, evidence: string, program: string) =>
  db.api.asUser(who.principal, (q) => q.one<{ id: string }>(
    "select id from hp.record_consent($1, 'program_application', $2, $3, $4)", [subject, NOTICE, evidence, program]));
const apply = async (who: TestPerson, subject: string, program: string, fields: object = answers) =>
  (await db.api.asUser(who.principal, (q) => q.one<{ id: string }>("select hp.submit_application($1, $2, $3) as id", [program, subject, fields]))).id;
const open = (who: TestPerson, id: string) =>
  db.api.asUser(who.principal, (q) => q.rows<{ field_name: string }>("select * from hp.open_application($1)", [id]));

async function applied() {
  const program = await openProgram();
  const person = await newPerson(db);
  const consent = await agree(person, person.subject, person.assurance, program);
  return { program, person, consent: consent.id, id: await apply(person, person.subject, program) };
}

describe("applications", () => {
  it("need consent for that exact program", async () => {
    const [one, two] = [await openProgram(), await openProgram()];
    const person = await newPerson(db);
    await agree(person, person.subject, person.assurance, one);
    await expect(apply(person, person.subject, two)).rejects.toMatchObject({ code: "CONSENT_REQUIRED" });
    expect(await apply(person, person.subject, one)).toBeTruthy();
    await expect(apply(person, person.subject, one)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("can hold only the questions the program declared", async () => {
    const program = await openProgram();
    const person = await newPerson(db);
    await agree(person, person.subject, person.assurance, program);
    await expect(apply(person, person.subject, program, { ...answers, contact_email: sealed })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(db.api.asUser(org.owner.principal, (q) => q.rows("select hp.save_program($1, null, $2)",
      [org.id, { title: "Too curious", allowed_fields: ["home_address"] }]))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("cannot be widened after the program opened", async () => {
    const program = await openProgram();
    await expect(db.api.asUser(org.owner.principal, (q) => q.rows("select hp.save_program($1, $2, $3)",
      [org.id, program, { title: "Wider", allowed_fields: ["display_name", "contact_email"] }]))).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("are readable only by the right role in that organization", async () => {
    const { id } = await applied();
    expect((await open(org.owner, id)).map((f) => f.field_name)).toEqual(["display_name", "statement"]);
    const author = await newPerson(db);
    await db.api.asUser(org.owner.principal, (q) => q.rows("select hp.set_org_member($1, $2, 'author')", [org.id, author.principal]));
    const stranger = await newPerson(db);
    for (const who of [other.owner, author, stranger]) {
      await expect(open(who, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(await db.api.asUser(who.principal, (q) => q.rows("select id from hp.applications where id = $1", [id]))).toEqual([]);
      await expect(db.api.asUser(who.principal, (q) => q.rows("select hp.decide_application($1, 'accepted')", [id])))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(db.api.asUser(org.owner.principal, (q) => q.rows("select * from hp.application_fields"))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("leave a trace each time someone reads them", async () => {
    const { id } = await applied();
    await open(org.owner, id);
    const { rows } = await db.admin.query("select actor_ref from hp.audit_events where action_code = 'application.opened' and resource_ref = $1", [`application:${id}`]);
    expect(rows).toEqual([{ actor_ref: org.owner.principal }]);
  });

  it("vanish from the organization and lose their answers when consent is withdrawn", async () => {
    const { id, person, consent } = await applied();
    await db.api.asUser(org.owner.principal, (q) => q.rows("select hp.decide_application($1, 'in_review')", [id]));
    await db.api.asUser(person.principal, (q) => q.rows("select hp.withdraw_consent($1)", [consent]));
    await expect(open(org.owner, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const { rows } = await db.admin.query("select 1 from hp.application_fields where application_id = $1", [id]);
    expect(rows).toEqual([]);
    // The message about the decision is no longer sent either.
    await db.worker.asWorker((q) => q.rows("select * from hp.next_notification()"));
    const { rows: notes } = await db.admin.query("select state from hp.notifications where consent_id = $1", [consent]);
    expect(notes).toEqual([{ state: "cancelled" }]);
  });

  it("for a child need the verified guardian, and end when that relationship is suspended", async () => {
    const program = await openProgram();
    const { guardian, child, relationship, evidence } = await newFamily(db);
    await agree(guardian, child, evidence, program);
    const id = await apply(guardian, child, program);
    expect(await open(org.owner, id)).toHaveLength(2);
    await db.api.asUser(guardian.principal, (q) => q.rows("select hp.suspend_relationship($1)", [relationship]));
    await expect(open(org.owner, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("close when the person who consented is suspended, before any job has run", async () => {
    const { id, person } = await applied();
    await db.admin.query("update hp.principals set account_status = 'suspended' where id = $1", [person.principal]);
    await expect(open(org.owner, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("are erased when the program's retention time ends", async () => {
    const { id } = await applied();
    await db.admin.query("update hp.applications set retention_until = now() where id = $1", [id]);
    await expect(open(org.owner, id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await db.worker.asWorker((q) => q.rows("select hp.run_due_work()"));
    expect((await db.admin.query("select 1 from hp.applications where id = $1", [id])).rows).toEqual([]);
  });
});

describe("reports for organizations", () => {
  const report = async (program: string, who = org.owner) =>
    (await db.api.asUser(who.principal, (q) => q.one<{ r: { by_state: Record<string, unknown>; total: unknown } }>("select hp.program_report($1) as r", [program]))).r;

  it("hide small numbers, including zero", async () => {
    const { program } = await applied();
    expect(await report(program)).toMatchObject({
      by_state: { submitted: "under 10", in_review: "under 10", accepted: "under 10", declined: "under 10" }, total: "under 10",
    });
  });

  it("round larger numbers and do not move during the day, so nobody can be singled out", async () => {
    const program = await openProgram();
    const people = await Promise.all(Array.from({ length: 13 }, () => newPerson(db)));
    for (const p of people) {
      await agree(p, p.subject, p.assurance, program);
      await apply(p, p.subject, program);
    }
    const first = await report(program);
    expect(first).toMatchObject({ by_state: { submitted: 10 }, total: 10 });
    for (const p of await Promise.all(Array.from({ length: 8 }, () => newPerson(db)))) {
      await agree(p, p.subject, p.assurance, program);
      await apply(p, p.subject, program);
    }
    expect(await report(program)).toEqual(first);
  });

  it("are refused to other organizations", async () => {
    const program = await openProgram();
    await expect(report(program, other.owner)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
