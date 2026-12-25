import type { VaultDatabase } from "@herpages/vault-port";

/**
 * Everything a person would want back, parents before children. `vault_meta`
 * is left out on purpose: it holds this device's key material.
 */
export const PORTABLE_TABLES = [
  "settings",
  "collections",
  "pages",
  "page_tags",
  "drafts",
  "media",
  "interests",
  "goals",
  "goal_steps",
  "activity_choices",
  "routines",
  "routine_events",
  "saved_opportunities",
] as const;

export type PortableTable = (typeof PORTABLE_TABLES)[number];
export type PortableRow = Record<string, string | number | null>;

const BATCH = 200;

export async function* readTable(db: VaultDatabase, table: PortableTable): AsyncGenerator<PortableRow[]> {
  let after = 0;
  for (;;) {
    const rows = await db.query<PortableRow & { _row: number }>(`SELECT rowid AS _row, * FROM ${table} WHERE rowid > ? ORDER BY rowid LIMIT ${BATCH}`, [after]);
    if (rows.length === 0) return;
    after = Number(rows[rows.length - 1]!._row);
    yield rows.map(({ _row, ...row }) => row as PortableRow);
  }
}

/** Table and column names are checked against the real schema, never taken from the archive. */
export async function insertRows(db: VaultDatabase, table: string, rows: unknown): Promise<void> {
  if (!PORTABLE_TABLES.includes(table as PortableTable) || !Array.isArray(rows)) throw new Error("Unexpected table in archive");
  const columns = new Set((await db.query<{ name: string }>(`PRAGMA table_info(${table})`)).map((column) => column.name));
  for (const row of rows as PortableRow[]) {
    const names = Object.keys(row);
    const values = Object.values(row);
    if (names.length === 0 || names.some((name) => !columns.has(name))) throw new Error("Unexpected column in archive");
    if (values.some((value) => value !== null && typeof value !== "string" && typeof value !== "number")) throw new Error("Unexpected value in archive");
    await db.execute(`INSERT INTO ${table} (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`, values);
  }
}
