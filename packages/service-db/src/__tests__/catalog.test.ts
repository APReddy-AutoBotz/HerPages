import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  listing, makeStaff, newOrganization, newPerson, startLocalPostgres, type LocalPostgres, type TestPerson,
} from "../testing/local-postgres.js";

let db: LocalPostgres;
let editor: TestPerson;
let org: { id: string; owner: TestPerson };
beforeAll(async () => {
  db = await startLocalPostgres();
  editor = await newPerson(db);
  await makeStaff(db, editor, "editor");
  org = await newOrganization(db);
});
afterAll(() => db?.stop());

interface Row { id: string; revision: number; status: string }
const save = (who: TestPerson, orgId: string | null, content: object, id: string | null = null, revision: number | null = null) =>
  db.api.asUser(who.principal, (q) => q.one<Row>("select * from hp.save_opportunity($1, $2, $3, $4)", [orgId, id, revision, content]));
const submit = (who: TestPerson, o: Row) =>
  db.api.asUser(who.principal, (q) => q.one<Row>("select * from hp.submit_opportunity($1, $2)", [o.id, o.revision]));
const decide = (who: TestPerson, o: Row, outcome: string, why = "Checked against the source") =>
  db.api.asUser(who.principal, (q) => q.one<Row>("select * from hp.decide_opportunity($1, $2, $3, $4)", [o.id, o.revision, outcome, why]));
const visible = async (id: string) =>
  (await db.api.asPublic((q) => q.rows("select id from hp.opportunities where id = $1", [id]))).length === 1;
const publish = async () => {
  const o = await submit(org.owner, await save(org.owner, org.id, listing()));
  return decide(editor, o, "published");
};

describe("listings", () => {
  it("are public only after someone else approved them", async () => {
    const draft = await save(org.owner, org.id, listing());
    expect(await visible(draft.id)).toBe(false);
    await expect(decide(org.owner, draft, "published")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(decide(editor, draft, "published")).rejects.toMatchObject({ code: "CONFLICT" });
    const review = await submit(org.owner, draft);
    expect(await visible(draft.id)).toBe(false);
    await decide(editor, review, "published");
    expect(await visible(draft.id)).toBe(true);
  });

  it("cannot be approved by an editor who wrote them or belongs to the organization", async () => {
    const own = await submit(editor, await save(editor, null, listing()));
    await expect(decide(editor, own, "published")).rejects.toMatchObject({ code: "FORBIDDEN" });
    const insider = await newPerson(db);
    await makeStaff(db, insider, "editor");
    await db.api.asUser(org.owner.principal, (q) => q.rows("select hp.set_org_member($1, $2, 'author')", [org.id, insider.principal]));
    const o = await submit(org.owner, await save(org.owner, org.id, listing()));
    await expect(decide(insider, o, "published")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await decide(editor, o, "published")).status).toBe("published");
  });

  it("leave the catalog when a published one is changed, until reviewed again", async () => {
    const o = await publish();
    const changed = await save(org.owner, org.id, listing({ application_url: "https://example.com/other" }), o.id, o.revision);
    expect(changed.status).toBe("under_review");
    expect(await visible(o.id)).toBe(false);
    // An approval of the old version does not count for the new one.
    await expect(decide(editor, o, "published")).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("refuse two people overwriting each other", async () => {
    const o = await save(org.owner, org.id, listing());
    await save(org.owner, org.id, listing({ title: "First change" }), o.id, o.revision);
    await expect(save(org.owner, org.id, listing({ title: "Second change" }), o.id, o.revision)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it.each([
    ["a non-https source", { source_url: "http://example.com" }],
    ["credentials in the address", { source_url: "https://user:pass@example.com/" }],
    ["a bare number", { application_url: "https://127.0.0.1/apply" }],
    ["a number in disguise", { application_url: "https://2130706433/apply" }],
    ["a machine without a public name", { application_url: "https://intranet/apply" }],
    ["another port", { application_url: "https://example.com:8443/apply" }],
    ["a script address", { application_url: "javascript:alert(1)" }],
    ["an unknown time zone", { timezone: "Mars/Base" }],
    ["a bad country", { countries: ["India"] }],
    ["no country", { countries: [] }],
    ["an impossible age range", { eligibility: { min_age: 30, max_age: 20, description: "x" } }],
    ["a missing organizer", { organizer: null }],
    ["a bad date", { deadline: "soon" }],
  ])("refuse %s", async (_name, change) => {
    await expect(save(org.owner, org.id, listing(change))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("keep unknown eligibility and deadline unknown", async () => {
    const o = await save(org.owner, org.id, listing({ deadline: null, eligibility: { min_age: null, max_age: null, description: "Not stated" }, cost_status: "unknown" }));
    const [row] = await db.api.asUser(org.owner.principal, (q) => q.rows("select deadline, min_age, max_age, cost_status from hp.opportunities where id = $1", [o.id]));
    expect(row).toEqual({ deadline: null, min_age: null, max_age: null, cost_status: "unknown" });
  });

  it("disappear at the deadline even before the background job runs", async () => {
    const o = await publish();
    await db.admin.query("update hp.opportunities set deadline = now() - interval '1 second' where id = $1", [o.id]);
    expect(await visible(o.id)).toBe(false);
    await db.worker.asWorker((q) => q.rows("select hp.run_due_work()"));
    const { rows } = await db.admin.query("select status from hp.opportunities where id = $1", [o.id]);
    expect(rows).toEqual([{ status: "expired" }]);
  });

  it("return to an editor when nobody has checked them in time", async () => {
    const o = await publish();
    await db.admin.query("update hp.opportunities set next_review_at = now() where id = $1", [o.id]);
    await db.worker.asWorker((q) => q.rows("select hp.run_due_work()"));
    expect(await visible(o.id)).toBe(false);
    const { rows } = await db.admin.query("select event_type from hp.outbox_events where resource_ref = $1", [`opportunity:${o.id}`]);
    expect(rows).toContainEqual({ event_type: "catalog.review_due" });
  });

  it("do not tell the public who wrote or checked them", async () => {
    await publish();
    for (const column of ["author_id", "org_id", "next_review_at"]) {
      await expect(db.api.asPublic((q) => q.rows(`select ${column} from hp.opportunities`))).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(db.api.asPublic((q) => q.rows("select * from hp.opportunity_reviews"))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("organizations", () => {
  it("cannot offer anything before they are verified", async () => {
    const fresh = await newOrganization(db, false);
    const draft = await save(fresh.owner, fresh.id, listing());
    await expect(submit(fresh.owner, draft)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("cannot be verified by their own member or by an ordinary person", async () => {
    const fresh = await newOrganization(db, false);
    await makeStaff(db, fresh.owner, "org_verifier");
    const stranger = await newPerson(db);
    for (const who of [fresh.owner, stranger]) {
      await expect(db.api.asUser(who.principal, (q) => q.rows("select hp.decide_organization($1, 'verified')", [fresh.id])))
        .rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("cannot see or change another organization's drafts", async () => {
    const other = await newOrganization(db);
    const o = await save(org.owner, org.id, listing());
    expect(await db.api.asUser(other.owner.principal, (q) => q.rows("select id from hp.opportunities where id = $1", [o.id]))).toEqual([]);
    await expect(save(other.owner, org.id, listing())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(save(other.owner, other.id, listing(), o.id, o.revision)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(submit(other.owner, o)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("lose their listings when suspended", async () => {
    const other = await newOrganization(db);
    const o = await decide(editor, await submit(other.owner, await save(other.owner, other.id, listing())), "published");
    const verifier = await newPerson(db);
    await makeStaff(db, verifier, "org_verifier");
    await db.api.asUser(verifier.principal, (q) => q.rows("select hp.decide_organization($1, 'suspended')", [other.id]));
    expect(await visible(o.id)).toBe(false);
  });

  it("stop a removed member straight away, and always keep an owner", async () => {
    const helper = await newPerson(db);
    const change = (sql: string, who = org.owner) => db.api.asUser(who.principal, (q) => q.rows(sql, [org.id, helper.principal]));
    await change("select hp.set_org_member($1, $2, 'author')");
    const o = await save(helper, org.id, listing());
    await change("select hp.revoke_org_member($1, $2)");
    await expect(save(helper, org.id, listing({ title: "Late change" }), o.id, o.revision)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(db.api.asUser(org.owner.principal, (q) => q.rows("select hp.revoke_org_member($1, $2)", [org.id, org.owner.principal])))
      .rejects.toMatchObject({ code: "CONFLICT" });
  });
});
