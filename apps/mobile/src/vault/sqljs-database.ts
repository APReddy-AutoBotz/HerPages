import type { VaultDatabase } from "@herpages/vault-port";
import type { Database } from "sql.js";
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";

/** Browser demo only: SQLite held in memory. Nothing is written to browser storage. */
export class SqlJsDatabase implements VaultDatabase {
  private db: Database | null = null;

  async open(): Promise<void> {
    const SQL = await initSqlJs();
    this.db = new SQL.Database();
  }

  async close(): Promise<void> {
    this.db?.close();
    this.db = null;
  }

  isOpen(): boolean {
    return this.db !== null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    if (!this.db) throw new Error("Database not open");
    this.db.run(sql, params as never[]);
  }

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.db) throw new Error("Database not open");
    const statement = this.db.prepare(sql);
    try {
      statement.bind(params as never[]);
      const rows: T[] = [];
      while (statement.step()) rows.push(statement.getAsObject() as T);
      return rows;
    } finally {
      statement.free();
    }
  }
}
