import { isValidTime, parseCivilDate, type CivilDate, type RoutineRule } from "@herpages/domain";
import type { VaultDatabase } from "@herpages/vault-port";
import { insertRows, readTable, type PortableRow, type PortableTable } from "./portable.js";
import { currentVersion, migrate } from "./schema.js";
import {
  StaleRevisionError,
  ValidationError,
  type ActivityChoice,
  type Draft,
  GOAL_AREAS,
  type Goal,
  type GoalArea,
  type GoalInput,
  type GoalStatus,
  type Growth,
  type Media,
  type Page,
  type PageFilter,
  type PageInput,
  type Routine,
  type RoutineInput,
  type SavedOpportunity,
} from "./types.js";

export const LIMITS = { title: 200, body: 100_000, tags: 12, tag: 40, goalTitle: 200, steps: 20, photos: 10, altText: 500 } as const;

export interface VaultStoreDeps {
  newId: () => string;
  now: () => Date;
}

interface PageRow {
  page_id: string;
  title: string;
  body: string;
  occurred_on: string;
  is_milestone: number;
  revision: number;
  created_at: string;
  updated_at: string;
  tags: string | null;
}

/** Lowercased, width-folded text so search works across scripts, Telugu included. */
export function normalizeForSearch(text: string): string {
  return text.normalize("NFKC").toLocaleLowerCase("en").replace(/\s+/g, " ").trim();
}

function normalizeTags(tags: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of tags) {
    const tag = raw.trim().replace(/^#/, "").replace(/\s+/g, " ").slice(0, LIMITS.tag);
    if (tag) seen.set(tag.toLocaleLowerCase("en"), tag);
  }
  return [...seen.values()].slice(0, LIMITS.tags);
}

function validatePage(input: PageInput): PageInput {
  const title = input.title.trim();
  const body = input.body.trimEnd();
  if (!title && !body.trim()) throw new ValidationError("body", "empty");
  if (title.length > LIMITS.title) throw new ValidationError("title", "too_long");
  if (body.length > LIMITS.body) throw new ValidationError("body", "too_long");
  if (!parseCivilDate(input.occurredOn)) throw new ValidationError("occurredOn", "invalid_date");
  return { title, body, occurredOn: input.occurredOn, tags: normalizeTags(input.tags), isMilestone: input.isMilestone };
}

/**
 * All private local data. Every read and write goes through one queue, because a
 * single SQLite connection cannot interleave two transactions safely.
 */
export class VaultStore {
  private tail: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly db: VaultDatabase,
    private readonly deps: VaultStoreDeps,
    /** Names this vault inside authenticated data. Not a secret. */
    readonly personalCollectionId: string,
  ) {}

  static async open(db: VaultDatabase, deps: VaultStoreDeps): Promise<VaultStore> {
    await migrate(db);
    const existing = await db.query<{ collection_id: string }>(
      "SELECT collection_id FROM collections WHERE kind = 'personal' LIMIT 1",
    );
    let collectionId = existing[0]?.collection_id;
    if (!collectionId) {
      collectionId = deps.newId();
      await db.execute("INSERT INTO collections (collection_id, kind, created_at) VALUES (?, 'personal', ?)", [
        collectionId,
        deps.now().toISOString(),
      ]);
    }
    return new VaultStore(db, deps, collectionId);
  }

  /**
   * Fills an empty database from an archive in one transaction, then upgrades it.
   * If anything fails the caller must delete the database file.
   */
  static async restore(
    db: VaultDatabase,
    deps: VaultStoreDeps,
    schemaVersion: number,
    work: (insert: (table: string, rows: unknown) => Promise<void>) => Promise<void>,
  ): Promise<VaultStore> {
    if ((await currentVersion(db)) !== 0) throw new Error("Restore needs an empty database");
    await migrate(db, schemaVersion);
    await db.execute("BEGIN IMMEDIATE");
    try {
      await work((table, rows) => insertRows(db, table, rows));
      const broken = await db.query("PRAGMA foreign_key_check");
      if (broken.length > 0) throw new Error("Archive records do not fit together");
      await db.execute("COMMIT");
    } catch (error) {
      await db.execute("ROLLBACK").catch(() => undefined);
      throw error;
    }
    return VaultStore.open(db, deps);
  }

  /** A consistent copy of every portable table. Writes wait until `work` finishes. */
  snapshot<T>(work: (rows: (table: PortableTable) => AsyncGenerator<PortableRow[]>) => Promise<T>): Promise<T> {
    return this.transaction(() => work((table) => readTable(this.db, table)));
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.tail.then(work, work);
    this.tail = run.catch(() => undefined);
    return run;
  }

  private transaction<T>(work: () => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      await this.db.execute("BEGIN IMMEDIATE");
      try {
        const result = await work();
        await this.db.execute("COMMIT");
        return result;
      } catch (error) {
        await this.db.execute("ROLLBACK").catch(() => undefined);
        throw error;
      }
    });
  }

  private read<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    return this.enqueue(() => this.db.query<T>(sql, params));
  }

  private stamp(): string {
    return this.deps.now().toISOString();
  }

  /** Waits for queued work, then closes the database. */
  close(): Promise<void> {
    return this.enqueue(() => this.db.close());
  }

  // Device-only records: key material and receipts. Never part of an archive.

  async getMeta<T>(key: string): Promise<T | null> {
    const rows = await this.read<{ value: string }>("SELECT value FROM vault_meta WHERE key = ?", [key]);
    return rows[0] ? (JSON.parse(rows[0].value) as T) : null;
  }

  async setMeta(key: string, value: unknown): Promise<void> {
    await this.enqueue(() =>
      this.db.execute("INSERT INTO vault_meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [key, JSON.stringify(value)]),
    );
  }

  // Settings

  async getSetting<T>(key: string): Promise<T | null> {
    const rows = await this.read<{ value: string }>("SELECT value FROM settings WHERE key = ?", [key]);
    return rows[0] ? (JSON.parse(rows[0].value) as T) : null;
  }

  async setSetting(key: string, value: unknown): Promise<void> {
    await this.enqueue(() =>
      this.db.execute(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        [key, JSON.stringify(value)],
      ),
    );
  }

  // Pages

  /** Saves a Page and removes its draft in one transaction. */
  async createPage(input: PageInput, draftId?: string): Promise<Page> {
    const clean = validatePage(input);
    const id = this.deps.newId();
    const at = this.stamp();
    await this.transaction(async () => {
      await this.db.execute(
        `INSERT INTO pages (page_id, collection_id, title, body, occurred_on, is_milestone, revision, search_text, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [id, this.personalCollectionId, clean.title, clean.body, clean.occurredOn, clean.isMilestone ? 1 : 0, this.searchText(clean), at, at],
      );
      await this.writeTags(id, clean.tags);
      if (draftId) await this.db.execute("DELETE FROM drafts WHERE draft_id = ?", [draftId]);
    });
    return { ...clean, id, revision: 1, createdAt: at, updatedAt: at };
  }

  /** `expectedRevision` stops an edit from silently overwriting a newer one. */
  async updatePage(id: string, expectedRevision: number, input: PageInput, draftId?: string): Promise<Page> {
    const clean = validatePage(input);
    const at = this.stamp();
    const createdAt = await this.transaction(async () => {
      const rows = await this.db.query<{ revision: number; created_at: string }>(
        "SELECT revision, created_at FROM pages WHERE page_id = ?",
        [id],
      );
      if (!rows[0] || rows[0].revision !== expectedRevision) throw new StaleRevisionError();
      await this.db.execute(
        `UPDATE pages SET title = ?, body = ?, occurred_on = ?, is_milestone = ?, revision = revision + 1, search_text = ?, updated_at = ?
         WHERE page_id = ?`,
        [clean.title, clean.body, clean.occurredOn, clean.isMilestone ? 1 : 0, this.searchText(clean), at, id],
      );
      await this.db.execute("DELETE FROM page_tags WHERE page_id = ?", [id]);
      await this.writeTags(id, clean.tags);
      if (draftId) await this.db.execute("DELETE FROM drafts WHERE draft_id = ?", [draftId]);
      return rows[0].created_at;
    });
    return { ...clean, id, revision: expectedRevision + 1, createdAt, updatedAt: at };
  }

  async getPage(id: string): Promise<Page | null> {
    const rows = await this.read<PageRow>(`${PAGE_SELECT} WHERE p.page_id = ? GROUP BY p.page_id`, [id]);
    return rows[0] ? toPage(rows[0]) : null;
  }

  /** Every search word must appear. Runs entirely on this device. */
  async listPages(filter: PageFilter = {}): Promise<Page[]> {
    const { where, params } = pageWhere(filter);
    const rows = await this.read<PageRow>(
      `${PAGE_SELECT} ${where} GROUP BY p.page_id ORDER BY p.occurred_on DESC, p.created_at DESC, p.page_id LIMIT ? OFFSET ?`,
      [...params, Math.min(filter.limit ?? 50, 200), filter.offset ?? 0],
    );
    return rows.map(toPage);
  }

  async countPages(filter: PageFilter = {}): Promise<number> {
    const { where, params } = pageWhere(filter);
    const rows = await this.read<{ total: number }>(`SELECT count(*) AS total FROM pages p ${where}`, params);
    return Number(rows[0]?.total ?? 0);
  }

  async listTags(): Promise<{ tag: string; count: number }[]> {
    const rows = await this.read<{ tag: string; total: number }>(
      "SELECT tag, count(*) AS total FROM page_tags GROUP BY tag ORDER BY total DESC, tag LIMIT 50",
    );
    return rows.map((row) => ({ tag: row.tag, count: Number(row.total) }));
  }

  /** Permanently removes the Page, its tags, media records and any draft of it. */
  async deletePage(id: string): Promise<void> {
    await this.transaction(async () => {
      await this.db.execute("DELETE FROM drafts WHERE page_id = ?", [id]);
      await this.db.execute("DELETE FROM pages WHERE page_id = ?", [id]);
    });
  }

  private async writeTags(pageId: string, tags: string[]): Promise<void> {
    for (const tag of tags) {
      await this.db.execute("INSERT INTO page_tags (page_id, tag) VALUES (?, ?)", [pageId, tag]);
    }
  }

  private searchText(input: PageInput): string {
    return normalizeForSearch([input.title, input.body, ...input.tags].join("\n"));
  }

  // Drafts hold unfinished edits so an app kill loses nothing. They live in the encrypted vault.

  async saveDraft(draft: { id?: string; pageId: string | null; input: PageInput }): Promise<string> {
    const id = draft.id ?? this.deps.newId();
    await this.enqueue(() =>
      this.db.execute(
        `INSERT INTO drafts (draft_id, page_id, payload, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (draft_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
        [id, draft.pageId, JSON.stringify(draft.input), this.stamp()],
      ),
    );
    return id;
  }

  async findDraft(pageId: string | null): Promise<Draft | null> {
    const rows = await this.read<{ draft_id: string; page_id: string | null; payload: string; updated_at: string }>(
      "SELECT * FROM drafts WHERE page_id IS ? ORDER BY updated_at DESC LIMIT 1",
      [pageId],
    );
    const row = rows[0];
    if (!row) return null;
    return { id: row.draft_id, pageId: row.page_id, input: JSON.parse(row.payload) as PageInput, updatedAt: row.updated_at };
  }

  async discardDraft(id: string): Promise<void> {
    await this.enqueue(() => this.db.execute("DELETE FROM drafts WHERE draft_id = ?", [id]));
  }

  // Photos. The encrypted file is written first and deleted last, so a crash can
  // leave an unreadable leftover file but never a Page pointing at nothing.

  async addMedia(media: Omit<Media, "createdAt">): Promise<Media> {
    const altText = media.altText.trim();
    if (altText.length > LIMITS.altText) throw new ValidationError("altText", "too_long");
    const createdAt = this.stamp();
    await this.transaction(async () => {
      const rows = await this.db.query<{ total: number }>("SELECT count(*) AS total FROM media WHERE page_id = ?", [media.pageId]);
      if (Number(rows[0]?.total ?? 0) >= LIMITS.photos) throw new ValidationError("photo", "too_many");
      await this.db.execute(
        "INSERT INTO media (media_id, page_id, file_name, data_key, mime_type, byte_length, alt_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [media.id, media.pageId, media.fileName, media.dataKey, media.mimeType, media.byteLength, altText, createdAt],
      );
    });
    return { ...media, altText, createdAt };
  }

  async listMedia(pageId: string | null): Promise<Media[]> {
    const rows = await this.read<Record<string, string | number>>(
      `SELECT * FROM media ${pageId === null ? "" : "WHERE page_id = ?"} ORDER BY created_at, media_id`,
      pageId === null ? [] : [pageId],
    );
    return rows.map((row) => ({
      id: String(row.media_id),
      pageId: String(row.page_id),
      fileName: String(row.file_name),
      dataKey: String(row.data_key),
      mimeType: String(row.mime_type),
      byteLength: Number(row.byte_length),
      altText: String(row.alt_text),
      createdAt: String(row.created_at),
    }));
  }

  async deleteMedia(id: string): Promise<void> {
    await this.enqueue(() => this.db.execute("DELETE FROM media WHERE media_id = ?", [id]));
  }

  // Interests

  async getInterests(): Promise<string[]> {
    const rows = await this.read<{ interest_id: string }>("SELECT interest_id FROM interests ORDER BY selected_at, interest_id");
    return rows.map((row) => row.interest_id);
  }

  async setInterests(ids: string[]): Promise<void> {
    const at = this.stamp();
    await this.transaction(async () => {
      await this.db.execute("DELETE FROM interests");
      for (const id of new Set(ids)) {
        await this.db.execute("INSERT INTO interests (interest_id, selected_at) VALUES (?, ?)", [id, at]);
      }
    });
  }

  // Goals

  async createGoal(input: GoalInput): Promise<Goal> {
    const clean = validateGoal(input);
    const id = this.deps.newId();
    const at = this.stamp();
    await this.enqueue(() =>
      this.db.execute(
        "INSERT INTO goals (goal_id, title, reason, area, status, target_date, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?, ?)",
        [id, clean.title, clean.reason, clean.area, clean.targetDate, at, at],
      ),
    );
    return { ...clean, id, status: "active", reachedAt: null, steps: [], createdAt: at, updatedAt: at };
  }

  async updateGoal(id: string, input: GoalInput): Promise<void> {
    const clean = validateGoal(input);
    await this.enqueue(() =>
      this.db.execute("UPDATE goals SET title = ?, reason = ?, area = ?, target_date = ?, updated_at = ? WHERE goal_id = ?", [
        clean.title,
        clean.reason,
        clean.area,
        clean.targetDate,
        this.stamp(),
        id,
      ]),
    );
  }

  /** Pausing keeps every step and its history. */
  async setGoalStatus(id: string, status: GoalStatus): Promise<void> {
    const at = this.stamp();
    await this.enqueue(() =>
      this.db.execute("UPDATE goals SET status = ?, reached_at = ?, updated_at = ? WHERE goal_id = ?", [status, status === "done" ? at : null, at, id]),
    );
  }

  async deleteGoal(id: string): Promise<void> {
    await this.enqueue(() => this.db.execute("DELETE FROM goals WHERE goal_id = ?", [id]));
  }

  async addGoalStep(goalId: string, title: string): Promise<void> {
    const clean = title.trim();
    if (!clean) throw new ValidationError("step", "empty");
    if (clean.length > LIMITS.goalTitle) throw new ValidationError("step", "too_long");
    await this.transaction(async () => {
      const rows = await this.db.query<{ total: number; last: number | null }>(
        "SELECT count(*) AS total, max(position) AS last FROM goal_steps WHERE goal_id = ?",
        [goalId],
      );
      if (Number(rows[0]?.total ?? 0) >= LIMITS.steps) throw new ValidationError("step", "too_many");
      await this.db.execute("INSERT INTO goal_steps (step_id, goal_id, title, position) VALUES (?, ?, ?, ?)", [
        this.deps.newId(),
        goalId,
        clean,
        Number(rows[0]?.last ?? 0) + 1,
      ]);
    });
  }

  async setStepDone(stepId: string, done: boolean): Promise<void> {
    await this.enqueue(() =>
      this.db.execute("UPDATE goal_steps SET done_at = ? WHERE step_id = ?", [done ? this.stamp() : null, stepId]),
    );
  }

  async deleteStep(stepId: string): Promise<void> {
    await this.enqueue(() => this.db.execute("DELETE FROM goal_steps WHERE step_id = ?", [stepId]));
  }

  async listGoals(): Promise<Goal[]> {
    return this.enqueue(async () => {
      const goals = await this.db.query<GoalRow>(
        `SELECT * FROM goals ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, updated_at DESC, goal_id`,
      );
      const steps = await this.db.query<{ step_id: string; goal_id: string; title: string; done_at: string | null }>(
        "SELECT step_id, goal_id, title, done_at FROM goal_steps ORDER BY position",
      );
      return goals.map((goal) => ({
        id: goal.goal_id,
        title: goal.title,
        reason: goal.reason,
        status: goal.status,
        area: goal.area,
        reachedAt: goal.reached_at,
        targetDate: goal.target_date,
        createdAt: goal.created_at,
        updatedAt: goal.updated_at,
        steps: steps
          .filter((step) => step.goal_id === goal.goal_id)
          .map((step) => ({ id: step.step_id, title: step.title, doneAt: step.done_at })),
      }));
    });
  }

  /** In the order it happened in the app, so a Page about long ago does not move what grew before it. */
  async listGrowth(): Promise<Growth[]> {
    const rows = await this.read<{ id: string; kind: Growth["kind"]; source: string; title: string; day: string; remarkable: number }>(
      `SELECT page_id AS id, 'page' AS kind, page_id AS source, title, occurred_on AS day, is_milestone AS remarkable, created_at AS at FROM pages
       UNION ALL SELECT step_id, 'step', goal_id, title, done_at, 0, done_at FROM goal_steps WHERE done_at IS NOT NULL
       UNION ALL SELECT goal_id, 'goal', goal_id, title, reached_at, 1, reached_at FROM goals WHERE reached_at IS NOT NULL
       ORDER BY at, kind DESC, id`,
    );
    return rows.map((row) => ({ id: row.id, kind: row.kind, source: row.source, title: row.title, day: row.day, remarkable: Number(row.remarkable) === 1 }));
  }

  // Activities

  async getActivityChoices(): Promise<Map<string, ActivityChoice>> {
    const rows = await this.read<{ activity_id: string; choice: ActivityChoice }>("SELECT activity_id, choice FROM activity_choices");
    return new Map(rows.map((row) => [row.activity_id, row.choice]));
  }

  async setActivityChoice(activityId: string, choice: ActivityChoice | null): Promise<void> {
    await this.enqueue(() =>
      choice === null
        ? this.db.execute("DELETE FROM activity_choices WHERE activity_id = ?", [activityId])
        : this.db.execute(
            `INSERT INTO activity_choices (activity_id, choice, chosen_at) VALUES (?, ?, ?)
             ON CONFLICT (activity_id) DO UPDATE SET choice = excluded.choice, chosen_at = excluded.chosen_at`,
            [activityId, choice, this.stamp()],
          ),
    );
  }

  // Routines

  async createRoutine(input: RoutineInput): Promise<Routine> {
    const clean = validateRoutine(input);
    const id = this.deps.newId();
    await this.enqueue(() =>
      this.db.execute("INSERT INTO routines (routine_id, title, rule, enabled, created_at) VALUES (?, ?, ?, 1, ?)", [
        id,
        clean.title,
        JSON.stringify(clean.rule),
        this.stamp(),
      ]),
    );
    return { ...clean, id, enabled: true, answers: {} };
  }

  async updateRoutine(id: string, input: RoutineInput): Promise<void> {
    const clean = validateRoutine(input);
    await this.enqueue(() =>
      this.db.execute("UPDATE routines SET title = ?, rule = ? WHERE routine_id = ?", [clean.title, JSON.stringify(clean.rule), id]),
    );
  }

  async setRoutineEnabled(id: string, enabled: boolean): Promise<void> {
    await this.enqueue(() => this.db.execute("UPDATE routines SET enabled = ? WHERE routine_id = ?", [enabled ? 1 : 0, id]));
  }

  async deleteRoutine(id: string): Promise<void> {
    await this.enqueue(() => this.db.execute("DELETE FROM routines WHERE routine_id = ?", [id]));
  }

  /** One answer per occurrence; answering again replaces it. */
  async answerRoutine(id: string, occurrenceKey: CivilDate, status: ActivityChoice | null): Promise<void> {
    await this.enqueue(() =>
      status === null
        ? this.db.execute("DELETE FROM routine_events WHERE routine_id = ? AND occurrence_key = ?", [id, occurrenceKey])
        : this.db.execute(
            `INSERT INTO routine_events (routine_id, occurrence_key, status, recorded_at) VALUES (?, ?, ?, ?)
             ON CONFLICT (routine_id, occurrence_key) DO UPDATE SET status = excluded.status, recorded_at = excluded.recorded_at`,
            [id, occurrenceKey, status, this.stamp()],
          ),
    );
  }

  /** Includes answers from `answersSince` onward. */
  async listRoutines(answersSince: CivilDate): Promise<Routine[]> {
    return this.enqueue(async () => {
      const rows = await this.db.query<{ routine_id: string; title: string; rule: string; enabled: number }>(
        "SELECT routine_id, title, rule, enabled FROM routines ORDER BY created_at, routine_id",
      );
      const events = await this.db.query<{ routine_id: string; occurrence_key: string; status: ActivityChoice }>(
        "SELECT routine_id, occurrence_key, status FROM routine_events WHERE occurrence_key >= ?",
        [answersSince],
      );
      return rows.map((row) => ({
        id: row.routine_id,
        title: row.title,
        rule: JSON.parse(row.rule) as RoutineRule,
        enabled: Number(row.enabled) === 1,
        answers: Object.fromEntries(events.filter((e) => e.routine_id === row.routine_id).map((e) => [e.occurrence_key, e.status])),
      }));
    });
  }

  // Saved opportunities: only the public listing id and a private note.

  async listSavedOpportunities(): Promise<SavedOpportunity[]> {
    const rows = await this.read<{ opportunity_id: string; saved_at: string; note: string }>(
      "SELECT * FROM saved_opportunities ORDER BY saved_at DESC, opportunity_id",
    );
    return rows.map((row) => ({ opportunityId: row.opportunity_id, savedAt: row.saved_at, note: row.note }));
  }

  async saveOpportunity(opportunityId: string, note = ""): Promise<void> {
    await this.enqueue(() =>
      this.db.execute(
        `INSERT INTO saved_opportunities (opportunity_id, saved_at, note) VALUES (?, ?, ?)
         ON CONFLICT (opportunity_id) DO UPDATE SET note = excluded.note`,
        [opportunityId, this.stamp(), note.trim()],
      ),
    );
  }

  async unsaveOpportunity(opportunityId: string): Promise<void> {
    await this.enqueue(() => this.db.execute("DELETE FROM saved_opportunities WHERE opportunity_id = ?", [opportunityId]));
  }
}

interface GoalRow {
  goal_id: string;
  title: string;
  reason: string;
  area: GoalArea | null;
  reached_at: string | null;
  status: GoalStatus;
  target_date: CivilDate | null;
  created_at: string;
  updated_at: string;
}

const TAG_SEPARATOR = "\u001f";

const PAGE_SELECT = `SELECT p.page_id, p.title, p.body, p.occurred_on, p.is_milestone, p.revision, p.created_at, p.updated_at,
  group_concat(t.tag, char(31)) AS tags
  FROM pages p LEFT JOIN page_tags t ON t.page_id = p.page_id`;

function pageWhere(filter: PageFilter): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  const terms = normalizeForSearch(filter.query ?? "").split(" ").filter(Boolean).slice(0, 10);
  for (const term of terms) {
    clauses.push("p.search_text LIKE ? ESCAPE '\\'");
    params.push(`%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  }
  if (filter.tag) {
    clauses.push("EXISTS (SELECT 1 FROM page_tags x WHERE x.page_id = p.page_id AND x.tag = ?)");
    params.push(filter.tag);
  }
  if (filter.milestonesOnly) clauses.push("p.is_milestone = 1");
  return { where: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", params };
}

function toPage(row: PageRow): Page {
  return {
    id: row.page_id,
    title: row.title,
    body: row.body,
    occurredOn: row.occurred_on,
    isMilestone: Number(row.is_milestone) === 1,
    revision: Number(row.revision),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    tags: row.tags ? row.tags.split(TAG_SEPARATOR).sort((a, b) => a.localeCompare(b)) : [],
  };
}

function validateGoal(input: GoalInput): GoalInput {
  const title = input.title.trim();
  if (!title) throw new ValidationError("title", "empty");
  if (title.length > LIMITS.goalTitle) throw new ValidationError("title", "too_long");
  if (input.targetDate !== null && !parseCivilDate(input.targetDate)) throw new ValidationError("targetDate", "invalid_date");
  if (input.area !== null && !GOAL_AREAS.includes(input.area)) throw new ValidationError("area", "unknown");
  return { title, area: input.area, reason: input.reason.trim().slice(0, 1000), targetDate: input.targetDate };
}

function validateRoutine(input: RoutineInput): RoutineInput {
  const title = input.title.trim();
  if (!title) throw new ValidationError("title", "empty");
  if (title.length > LIMITS.goalTitle) throw new ValidationError("title", "too_long");
  if (!isValidTime(input.rule.time)) throw new ValidationError("time", "invalid_time");
  const weekdays = [...new Set(input.rule.weekdays)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (weekdays.length === 0) throw new ValidationError("weekdays", "empty");
  return { title, rule: { weekdays, time: input.rule.time } };
}
