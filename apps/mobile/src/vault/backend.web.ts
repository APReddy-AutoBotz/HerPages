import type { VaultDatabase } from "@herpages/vault-port";
import type { VaultBackend } from "./backend";
import { MemoryPhotoFiles } from "./memory-photo-files";
import { SqlJsDatabase } from "./sqljs-database";

/** A browser cannot hold a private vault (ADR-001), so this one forgets everything on reload. */
class MemoryBackend implements VaultBackend {
  readonly kind = "demo_memory" as const;
  readonly photos = new MemoryPhotoFiles();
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

  async restore(fill: (db: VaultDatabase) => Promise<void>): Promise<VaultDatabase> {
    if (this.db) throw new Error("A vault already exists");
    const db = await openSampleDatabase();
    try {
      await fill(db);
    } catch (error) {
      await db.close();
      this.photos.clear();
      throw error;
    }
    this.db = db;
    return db;
  }

  async destroy(): Promise<void> {
    this.photos.clear();
    await this.db?.close();
    this.db = null;
  }
}

export { MemoryPhotoFiles };

export async function openSampleDatabase(): Promise<VaultDatabase> {
  const db = new SqlJsDatabase();
  await db.open();
  return db;
}

export const deviceBackend: VaultBackend = new MemoryBackend();
