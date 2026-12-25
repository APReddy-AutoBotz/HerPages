import type { VaultDatabase } from "@herpages/vault-port";

/**
 * Ordered, append-only migrations. Never edit a released entry; add a new one.
 * Each runs in one transaction with its version bump, so an interrupted
 * migration leaves the previous schema intact.
 */
export const MIGRATIONS: readonly (readonly string[])[] = [
  [
    `CREATE TABLE vault_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
    `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
    `CREATE TABLE collections (
      collection_id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('personal','child_history','parent_private','family_shared')),
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE pages (
      page_id TEXT PRIMARY KEY,
      collection_id TEXT NOT NULL REFERENCES collections(collection_id),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      occurred_on TEXT NOT NULL,
      is_milestone INTEGER NOT NULL DEFAULT 0,
      revision INTEGER NOT NULL,
      search_text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX pages_by_date ON pages (occurred_on DESC, created_at DESC)`,
    `CREATE TABLE page_tags (
      page_id TEXT NOT NULL REFERENCES pages(page_id) ON DELETE CASCADE,
      tag TEXT NOT NULL,
      PRIMARY KEY (page_id, tag)
    )`,
    `CREATE TABLE drafts (
      draft_id TEXT PRIMARY KEY,
      page_id TEXT,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE media (
      media_id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL REFERENCES pages(page_id) ON DELETE CASCADE,
      file_name TEXT NOT NULL,
      data_key TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      byte_length INTEGER NOT NULL,
      alt_text TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE interests (
      interest_id TEXT PRIMARY KEY,
      selected_at TEXT NOT NULL
    )`,
    `CREATE TABLE goals (
      goal_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('active','paused','done')),
      target_date TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE goal_steps (
      step_id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL REFERENCES goals(goal_id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      position INTEGER NOT NULL,
      done_at TEXT
    )`,
    `CREATE TABLE activity_choices (
      activity_id TEXT PRIMARY KEY,
      choice TEXT NOT NULL CHECK (choice IN ('done','skipped')),
      chosen_at TEXT NOT NULL
    )`,
    `CREATE TABLE routines (
      routine_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      rule TEXT NOT NULL,
      enabled INTEGER NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE routine_events (
      routine_id TEXT NOT NULL REFERENCES routines(routine_id) ON DELETE CASCADE,
      occurrence_key TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('done','skipped')),
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (routine_id, occurrence_key)
    )`,
    `CREATE TABLE saved_opportunities (
      opportunity_id TEXT PRIMARY KEY,
      saved_at TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    )`,
  ],
  [
    // What a goal is about, if she says so, and when she reached it. Editing a goal must not change that day.
    `ALTER TABLE goals ADD COLUMN area TEXT`,
    `ALTER TABLE goals ADD COLUMN reached_at TEXT`,
    `UPDATE goals SET reached_at = updated_at WHERE status = 'done'`,
  ],
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export class UnsupportedSchemaError extends Error {
  constructor(found: number) {
    super(`This vault was written by a newer app version (schema ${found})`);
    this.name = "UnsupportedSchemaError";
  }
}

export async function currentVersion(db: VaultDatabase): Promise<number> {
  const rows = await db.query<{ user_version: number }>("PRAGMA user_version");
  return Number(rows[0]?.user_version ?? 0);
}

/** `target` below the newest version is only for restoring an archive written by an older app. */
export async function migrate(db: VaultDatabase, target = SCHEMA_VERSION): Promise<void> {
  await db.execute("PRAGMA foreign_keys = ON");
  const from = await currentVersion(db);
  if (Math.max(from, target) > SCHEMA_VERSION) throw new UnsupportedSchemaError(Math.max(from, target));
  for (let version = from; version < target; version++) {
    await db.execute("BEGIN IMMEDIATE");
    try {
      for (const statement of MIGRATIONS[version]!) await db.execute(statement);
      await db.execute(`PRAGMA user_version = ${version + 1}`);
      await db.execute("COMMIT");
    } catch (error) {
      await db.execute("ROLLBACK");
      throw error;
    }
  }
}
