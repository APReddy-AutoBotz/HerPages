import { DatabaseSync } from "node:sqlite";
import type { VaultDatabase } from "@herpages/vault-port";

/** TEST DOUBLE: real SQLite without encryption. Not exported from the package. */
export class NodeSqliteDatabase implements VaultDatabase {
  private db: DatabaseSync | null;

  constructor(path = ":memory:") {
    this.db = new DatabaseSync(path);
  }

  async open(): Promise<void> {}

  async close(): Promise<void> {
    this.db?.close();
    this.db = null;
  }

  isOpen(): boolean {
    return this.db !== null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    if (!this.db) throw new Error("Database not open");
    if (params.length === 0) this.db.exec(sql);
    else this.db.prepare(sql).run(...(params as never[]));
  }

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.db) throw new Error("Database not open");
    return this.db.prepare(sql).all(...(params as never[])) as T[];
  }
}
