import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrate, StaleRevisionError, UnsupportedSchemaError, ValidationError, VaultStore, type PageInput } from "../index.js";
import { NodeSqliteDatabase } from "../testing/node-sqlite.js";

const deps = { newId: () => randomUUID(), now: () => new Date() };

function page(overrides: Partial<PageInput> = {}): PageInput {
  return { title: "Rain on the terrace", body: "We made paper boats.", occurredOn: "2026-08-14", tags: [], isMilestone: false, ...overrides };
}

describe("VaultStore pages", () => {
  let store: VaultStore;
  beforeEach(async () => {
    store = await VaultStore.open(new NodeSqliteDatabase(), deps);
  });

  it("creates, reads, edits and deletes a Page", async () => {
    const created = await store.createPage(page({ tags: ["family", "#Monsoon", "Family"] }));
    expect(created.tags).toHaveLength(2);
    const updated = await store.updatePage(created.id, 1, page({ body: "Seven boats sank." }));
    expect(updated.revision).toBe(2);
    expect((await store.getPage(created.id))?.body).toBe("Seven boats sank.");
    await store.deletePage(created.id);
    expect(await store.getPage(created.id)).toBeNull();
    expect(await store.listTags()).toEqual([]);
  });

  it("accepts a title alone or text alone, but not neither", async () => {
    await store.createPage(page({ body: "" }));
    await store.createPage(page({ title: "" }));
    await expect(store.createPage(page({ title: " ", body: "  \n" }))).rejects.toBeInstanceOf(ValidationError);
    await expect(store.createPage(page({ occurredOn: "2026-02-30" }))).rejects.toMatchObject({ field: "occurredOn" });
    expect(await store.countPages()).toBe(2);
  });

  it("refuses to overwrite a newer edit", async () => {
    const created = await store.createPage(page());
    await store.updatePage(created.id, 1, page({ body: "first" }));
    await expect(store.updatePage(created.id, 1, page({ body: "stale" }))).rejects.toBeInstanceOf(StaleRevisionError);
    expect((await store.getPage(created.id))?.body).toBe("first");
  });

  it("finds words in any order, any case, and in Telugu, treating wildcards literally", async () => {
    await store.createPage(page({ title: "Pottery Class", body: "Clay everywhere", tags: ["making"] }));
    await store.createPage(page({ title: "అమ్మతో తోట", body: "గులాబీలు నాటాము" }));
    await store.createPage(page({ title: "Saved 100%", body: "of the_plan" }));
    const titles = async (query: string) => (await store.listPages({ query })).map((p) => p.title);
    expect(await titles("everywhere POTTERY")).toEqual(["Pottery Class"]);
    expect(await titles("making")).toEqual(["Pottery Class"]);
    expect(await titles("గులాబీ")).toEqual(["అమ్మతో తోట"]);
    expect(await titles("%")).toEqual(["Saved 100%"]);
    expect(await titles("_")).toEqual(["Saved 100%"]);
    expect(await titles("' OR 1=1 --")).toEqual([]);
  });

  it("filters by tag and milestone and orders by the date it happened", async () => {
    await store.createPage(page({ title: "Older", occurredOn: "1984-03-02", isMilestone: true }));
    await store.createPage(page({ title: "Newer", occurredOn: "2026-01-05", tags: ["work"] }));
    expect((await store.listPages()).map((p) => p.title)).toEqual(["Newer", "Older"]);
    expect((await store.listPages({ milestonesOnly: true })).map((p) => p.title)).toEqual(["Older"]);
    expect((await store.listPages({ tag: "work" })).map((p) => p.title)).toEqual(["Newer"]);
  });

  it("keeps concurrent writes from interleaving", async () => {
    await Promise.all(Array.from({ length: 40 }, (_, i) => store.createPage(page({ title: `P${i}`, tags: ["a", "b"] }))));
    expect(await store.countPages()).toBe(40);
    expect(await store.listTags()).toEqual([
      { tag: "a", count: 40 },
      { tag: "b", count: 40 },
    ]);
  });

  it("removes the draft in the same transaction that saves the Page", async () => {
    const draftId = await store.saveDraft({ pageId: null, input: page({ title: "half" }) });
    expect((await store.findDraft(null))?.input.title).toBe("half");
    await store.createPage(page(), draftId);
    expect(await store.findDraft(null)).toBeNull();
  });
});

describe("TST-002: interruption", () => {
  let dir: string;
  let opened: NodeSqliteDatabase[];
  /** A notebook in a file. Windows does not delete a file that is still open, so each one is closed afterwards. */
  const onDisk = (path = join(dir, "v.db")) => {
    const db = new NodeSqliteDatabase(path);
    opened.push(db);
    return db;
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "vault-"));
    opened = [];
  });
  afterEach(async () => {
    // One of them was closed by its test already, in the middle of a change.
    for (const db of opened) await db.close().catch(() => undefined);
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps the last committed revision when a write fails halfway", async () => {
    const db = onDisk();
    const store = await VaultStore.open(db, deps);
    const created = await store.createPage(page({ tags: ["kept"] }));

    const execute = db.execute.bind(db);
    db.execute = async (sql, params) => {
      if (sql.startsWith("INSERT INTO page_tags")) throw new Error("disk full");
      return execute(sql, params);
    };
    await expect(store.updatePage(created.id, 1, page({ body: "lost", tags: ["new"] }))).rejects.toThrow("disk full");
    db.execute = execute;
    expect(await store.getPage(created.id)).toMatchObject({ body: "We made paper boats.", tags: ["kept"], revision: 1 });
  });

  it("rolls back when the process dies mid-transaction and reopens cleanly", async () => {
    const path = join(dir, "v.db");
    const first = onDisk(path);
    const store = await VaultStore.open(first, deps);
    const created = await store.createPage(page());
    await store.saveDraft({ pageId: created.id, input: page({ body: "unfinished" }) });
    await first.execute("BEGIN IMMEDIATE");
    await first.execute("UPDATE pages SET body = 'torn'");
    await first.close();

    const reopened = await VaultStore.open(onDisk(path), deps);
    expect((await reopened.getPage(created.id))?.body).toBe("We made paper boats.");
    expect((await reopened.findDraft(created.id))?.input.body).toBe("unfinished");
  });

  it("brings a notebook from before leaves up to date and keeps what was in it", async () => {
    const db = new NodeSqliteDatabase();
    await migrate(db, 1);
    const goal = "INSERT INTO goals (goal_id, title, reason, status, target_date, created_at, updated_at) VALUES (?, ?, '', ?, NULL, '2026-05-01T08:00:00.000Z', ?)";
    await db.execute(goal, ["g1", "Learn to swim", "done", "2026-06-02T08:00:00.000Z"]);
    await db.execute(goal, ["g2", "Open a shop", "active", "2026-06-03T08:00:00.000Z"]);
    const store = await VaultStore.open(db, deps);
    expect((await store.listGoals()).map(({ title, status, area, reachedAt }) => ({ title, status, area, reachedAt }))).toEqual([
      { title: "Open a shop", status: "active", area: null, reachedAt: null },
      { title: "Learn to swim", status: "done", area: null, reachedAt: "2026-06-02T08:00:00.000Z" },
    ]);
    expect((await store.listGrowth()).map(({ title, remarkable }) => ({ title, remarkable }))).toEqual([{ title: "Learn to swim", remarkable: true }]);
  });

  it("refuses a vault from a newer app instead of guessing", async () => {
    const db = onDisk();
    await db.execute("PRAGMA user_version = 99");
    await expect(VaultStore.open(db, deps)).rejects.toBeInstanceOf(UnsupportedSchemaError);
  });
});

describe("goals, interests and choices", () => {
  let store: VaultStore;
  beforeEach(async () => {
    store = await VaultStore.open(new NodeSqliteDatabase(), deps);
  });

  it("lists what has grown in the order it happened, with goals she reached and steps she finished", async () => {
    let clock = Date.parse("2026-02-01T08:00:00Z");
    store = await VaultStore.open(new NodeSqliteDatabase(), { ...deps, now: () => new Date((clock += 1000)) });
    const goal = await store.createGoal({ title: "Swim fifty metres", reason: "", area: "health", targetDate: null });
    await store.addGoalStep(goal.id, "Find a pool");
    await store.addGoalStep(goal.id, "Buy goggles");
    const now = await store.createPage({ title: "New job", body: "secret words", occurredOn: "2026-02-01", tags: [], isMilestone: true });
    await store.setStepDone((await store.listGoals())[0]!.steps[0]!.id, true);
    await store.setGoalStatus(goal.id, "done");
    const long = await store.createPage({ title: "", body: "The night train.", occurredOn: "1975-02-03", tags: [], isMilestone: false });
    const growth = await store.listGrowth();
    expect(growth.map((g) => [g.kind, g.title, g.source, g.remarkable])).toEqual([
      ["page", "New job", now.id, true],
      ["step", "Find a pool", goal.id, false],
      ["goal", "Swim fifty metres", goal.id, true],
      ["page", "", long.id, false],
    ]);
    expect(JSON.stringify(growth)).not.toContain("secret words");
  });

  it("keeps what a goal is about and the day it was reached, and forgets that day if it is reopened", async () => {
    const input = { title: "Save for a course", reason: "", area: "learning", targetDate: null } as const;
    const goal = await store.createGoal(input);
    await store.setGoalStatus(goal.id, "done");
    const reached = (await store.listGoals())[0]!.reachedAt;
    expect(reached).toBeTruthy();
    await store.updateGoal(goal.id, { ...input, title: "Save for the course", area: "work" });
    expect((await store.listGoals())[0]).toMatchObject({ area: "work", reachedAt: reached });
    await store.setGoalStatus(goal.id, "active");
    expect((await store.listGoals())[0]!.reachedAt).toBeNull();
    await expect(store.createGoal({ ...input, area: "marriage" as never })).rejects.toMatchObject({ field: "area" });
  });

  it("keeps steps and history when a goal is paused and resumed", async () => {
    const goal = await store.createGoal({ title: "Learn to swim", reason: "", area: null, targetDate: null });
    await store.addGoalStep(goal.id, "Find a pool");
    const [step] = (await store.listGoals())[0]!.steps;
    await store.setStepDone(step!.id, true);
    await store.setGoalStatus(goal.id, "paused");
    await store.setGoalStatus(goal.id, "active");
    const [after] = await store.listGoals();
    expect(after).toMatchObject({ status: "active", steps: [{ title: "Find a pool" }] });
    expect(after!.steps[0]!.doneAt).not.toBeNull();
    await store.deleteGoal(goal.id);
    expect(await store.listGoals()).toEqual([]);
  });

  it("replaces interests as a set and clears activity choices", async () => {
    await store.setInterests(["art", "art", "science"]);
    expect((await store.getInterests()).sort()).toEqual(["art", "science"]);
    await store.setInterests([]);
    expect(await store.getInterests()).toEqual([]);
    await store.setActivityChoice("a1", "skipped");
    await store.setActivityChoice("a1", "done");
    expect((await store.getActivityChoices()).get("a1")).toBe("done");
    await store.setActivityChoice("a1", null);
    expect((await store.getActivityChoices()).size).toBe(0);
  });
});

describe("routines", () => {
  it("records one answer per occurrence and forgets nothing when switched off", async () => {
    const store = await VaultStore.open(new NodeSqliteDatabase(), deps);
    const routine = await store.createRoutine({ title: "Stretch", rule: { weekdays: [5, 1, 1], time: "07:30" } });
    expect(routine.rule.weekdays).toEqual([1, 5]);
    await store.answerRoutine(routine.id, "2026-12-25", "skipped");
    await store.answerRoutine(routine.id, "2026-12-25", "done");
    await store.setRoutineEnabled(routine.id, false);
    const [saved] = await store.listRoutines("2026-12-01");
    expect(saved).toMatchObject({ enabled: false, answers: { "2026-12-25": "done" } });
    await expect(store.createRoutine({ title: "x", rule: { weekdays: [], time: "07:30" } })).rejects.toBeInstanceOf(ValidationError);
    await expect(store.createRoutine({ title: "x", rule: { weekdays: [1], time: "25:00" } })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("NFR-03: scale", () => {
  it("searches 10,000 Pages well inside the 500 ms target", async () => {
    const db = new NodeSqliteDatabase();
    const store = await VaultStore.open(db, deps);
    const [row] = await db.query<{ collection_id: string }>("SELECT collection_id FROM collections");
    const filler = "An ordinary afternoon with tea and a long walk home. ".repeat(12);
    await db.execute("BEGIN");
    for (let i = 0; i < 10_000; i++) {
      const text = `${filler} entry ${i}`;
      await db.execute(
        `INSERT INTO pages (page_id, collection_id, title, body, occurred_on, is_milestone, revision, search_text, created_at, updated_at)
         VALUES (?, ?, ?, ?, '2026-01-01', 0, 1, ?, '2026', '2026')`,
        [String(i), row!.collection_id, `Entry ${i}`, text, text.toLowerCase()],
      );
    }
    await db.execute("COMMIT");
    const start = performance.now();
    const found = await store.listPages({ query: "entry 9876" });
    expect(performance.now() - start).toBeLessThan(500);
    expect(found).toHaveLength(1);
  });
});
