import type { VaultDatabase } from "@herpages/vault-port";
import type { VaultBackend } from "./backend";
import { SqlJsDatabase } from "./sqljs-database";

/** A browser cannot hold a private vault (ADR-001), so this one forgets everything on reload. */
class MemoryBackend implements VaultBackend {
  readonly kind = "demo_memory" as const;
  private db: VaultDatabase | null = null;

  async presence() {
    return this.db ? ("present" as const) : ("none" as const);
  }

  async create(): Promise<VaultDatabase> {
    this.db = await openSampleDatabase();
    return this.db;
  }

  async unlock(): Promise<VaultDatabase | null> {
    return this.db;
  }

  async destroy(): Promise<void> {
    await this.db?.close();
    this.db = null;
  }
}

export async function openSampleDatabase(): Promise<VaultDatabase> {
  const db = new SqlJsDatabase();
  await db.open();
  return db;
}

export const deviceBackend: VaultBackend = new MemoryBackend();
