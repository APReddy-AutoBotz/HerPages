import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activity, makeStaff, newOrganization, newPerson, startLocalPostgres, type LocalPostgres, type TestPerson } from "../testing/local-postgres.js";

let db: LocalPostgres;
let writer: TestPerson, checker: TestPerson;
beforeAll(async () => {
  db = await startLocalPostgres();
  [writer, checker] = [await newPerson(db), await newPerson(db)];
  for (const who of [writer, checker]) await makeStaff(db, who, "editor");
});
afterAll(() => db?.stop());

interface Row { id: string; revision: number; status: string }
const one = (who: TestPerson, sql: string, values: unknown[]) => db.api.asUser(who.principal, (q) => q.one<Row>(sql, values));
const save = (who: TestPerson, content: object, of: Row | null = null) => one(who, "select * from hp.save_activity($1, $2, $3)", [of?.id ?? null, of?.revision ?? null, content]);
const submit = (who: TestPerson, a: Row) => one(who, "select * from hp.submit_activity($1, $2)", [a.id, a.revision]);
const decide = (who: TestPerson, a: Row, outcome: string, why = "Tried it at home") => one(who, "select * from hp.decide_activity($1, $2, $3, $4)", [a.id, a.revision, outcome, why]);
const visible = async (id: string) => (await db.api.asPublic((q) => q.rows("select id from hp.activities where id = $1", [id]))).length === 1;
const published = async () => decide(checker, await submit(writer, await save(writer, activity())), "published");

describe("activities (FR-026)", () => {
  it("are public only after somebody else approved them", async () => {
    const draft = await save(writer, activity());
    await expect(decide(checker, draft, "published")).rejects.toMatchObject({ code: "CONFLICT" });
    const waiting = await submit(writer, draft);
    await expect(decide(writer, waiting, "published")).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await visible(draft.id)).toBe(false);
    await decide(checker, waiting, "published");
    expect(await visible(draft.id)).toBe(true);
  });

  it("cannot be approved by anybody who wrote an earlier version", async () => {
    const first = await save(writer, activity());
    const second = await save(checker, activity({ title: "Better words" }), first);
    const waiting = await submit(writer, second);
    for (const who of [checker, writer]) await expect(decide(who, waiting, "published")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("are not written, seen or approved by an organization or an ordinary person", async () => {
    const { owner } = await newOrganization(db);
    const a = await published();
    for (const who of [owner, await newPerson(db)]) {
      await expect(save(who, activity())).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(decide(who, a, "suspended")).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(await db.api.asUser(who.principal, (q) => q.rows("select id from hp.activities"))).toEqual([]);
    }
  });

  it("go back to the desk when changed, and an old approval does not count", async () => {
    const a = await published();
    const changed = await save(writer, activity({ safety: null }), a);
    expect(changed).toMatchObject({ status: "under_review", revision: 2 });
    expect(await visible(a.id)).toBe(false);
    await expect(decide(checker, a, "published")).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(save(writer, activity(), a)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("stop being offered when nobody checked them in time, even before the worker runs", async () => {
    const a = await published();
    await db.admin.query("update hp.activities set next_review_at = now() where id = $1", [a.id]);
    expect(await visible(a.id)).toBe(false);
    await expect(db.worker.asWorker((q) => q.one("select hp.run_activity_work() as n"))).resolves.toMatchObject({ n: 1 });
    expect((await decide(checker, a, "published")).status).toBe("published");
    expect((await decide(checker, a, "rechecked")).status).toBe("published");
    await expect(decide(writer, a, "rechecked")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await decide(writer, a, "suspended");
    expect(await visible(a.id)).toBe(false);
  });

  it.each([
    ["no steps", { steps: [] }], ["an empty step", { steps: ["Look.", " "] }], ["an unknown theme", { themes: ["beauty"] }], ["no theme", { themes: [] }],
    ["ages the wrong way round", { min_age: 30, max_age: 20 }], ["no other way to do it", { adaptations: "" }], ["no source", { source: null }], ["an endless one", { minutes: 5000 }],
  ])("refuse %s", async (_name, change) => {
    await expect(save(writer, activity(change))).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("do not tell the public who wrote or checked them", async () => {
    for (const column of ["author_id", "revision"]) {
      await expect(db.api.asPublic((q) => q.rows(`select ${column} from hp.activities`))).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(db.api.asPublic((q) => q.rows("select * from hp.activity_reviews"))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
