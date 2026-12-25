import { SecureStoreAdapter, SqlCipherAdapter, KEY_LENGTH } from "@herpages/vault-native";
import type { VaultDatabase } from "@herpages/vault-port";
import * as Crypto from "expo-crypto";
import { File } from "expo-file-system";
import * as LocalAuthentication from "expo-local-authentication";
import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import type { VaultBackend, VaultPresence } from "./backend";

export type { VaultBackend, VaultPresence } from "./backend";

const DB_NAME = SqlCipherAdapter.DATABASE_NAME;
const DB_KEY = "herpages_vault_db_key";

function databaseFileExists(): boolean {
  const directory = String(defaultDatabaseDirectory);
  const uri = directory.startsWith("file://") ? directory : `file://${directory}`;
  return new File(`${uri}/${DB_NAME}`).exists;
}

class EncryptedDeviceBackend implements VaultBackend {
  readonly kind = "encrypted_device" as const;
  private readonly keys = new SecureStoreAdapter();

  async presence(): Promise<VaultPresence> {
    const key = await this.keys.retrieve(DB_KEY);
    const hasFile = databaseFileExists();
    key?.fill(0);
    if (key && hasFile) return "present";
    // A database without its key is unreadable. Say so; never delete it silently.
    if (hasFile) return "key_missing";
    return "none";
  }

  /** The key is stored before the database exists, so a crash between the two leaves no unreadable vault. */
  async create(): Promise<VaultDatabase> {
    if ((await this.presence()) !== "none") throw new Error("A vault already exists on this device");
    const key = await Crypto.getRandomBytesAsync(KEY_LENGTH);
    try {
      await this.keys.store(DB_KEY, key);
      const db = new SqlCipherAdapter();
      await db.open(key);
      return db;
    } finally {
      key.fill(0);
    }
  }

  async unlock(prompt: string): Promise<VaultDatabase | null> {
    const enrolled = await LocalAuthentication.getEnrolledLevelAsync();
    if (enrolled !== LocalAuthentication.SecurityLevel.NONE) {
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: prompt });
      if (!result.success) return null;
    }
    const key = await this.keys.retrieve(DB_KEY);
    if (!key) throw new Error("The vault key is missing");
    try {
      const db = new SqlCipherAdapter();
      await db.open(key);
      return db;
    } finally {
      key.fill(0);
    }
  }

  async destroy(): Promise<void> {
    if (databaseFileExists()) await deleteDatabaseAsync(DB_NAME);
    await this.keys.delete(DB_KEY);
  }
}

/** Sample data never touches the real vault: it lives in a separate in-memory database. */
class MemoryDatabase implements VaultDatabase {
  constructor(private db: SQLiteDatabase | null) {}

  async open(): Promise<void> {}

  async close(): Promise<void> {
    await this.db?.closeAsync();
    this.db = null;
  }

  isOpen(): boolean {
    return this.db !== null;
  }

  async execute(sql: string, params: unknown[] = []): Promise<void> {
    if (!this.db) throw new Error("Database not open");
    if (params.length === 0) await this.db.execAsync(sql);
    else await this.db.runAsync(sql, params as never[]);
  }

  async query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    if (!this.db) throw new Error("Database not open");
    return this.db.getAllAsync<T>(sql, params as never[]);
  }
}

export async function openSampleDatabase(): Promise<VaultDatabase> {
  return new MemoryDatabase(await openDatabaseAsync(":memory:"));
}

export const deviceBackend: VaultBackend = new EncryptedDeviceBackend();
