import type { PhotoFiles } from "@herpages/vault-archive";
import { SecureStoreAdapter, SqlCipherAdapter, KEY_LENGTH } from "@herpages/vault-native";
import type { VaultDatabase } from "@herpages/vault-port";
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as LocalAuthentication from "expo-local-authentication";
import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import type { VaultBackend, VaultPresence } from "./backend";
import { MemoryPhotoFiles } from "./memory-photo-files";

export { MemoryPhotoFiles };
export type { VaultBackend, VaultPresence } from "./backend";

const DB_NAME = SqlCipherAdapter.DATABASE_NAME;
const DB_KEY = "herpages_vault_db_key";

const STAGING_NAME = "herpages_restore.db";

function databaseFile(name: string): File {
  const directory = String(defaultDatabaseDirectory);
  return new File(`${directory.startsWith("file://") ? directory : `file://${directory}`}/${name}`);
}

async function deleteDatabase(name: string): Promise<void> {
  if (databaseFile(name).exists) await deleteDatabaseAsync(name);
}

/** Picker and image tools leave readable copies in the cache. None may outlive its import. */
function clearTemporaryFiles(): void {
  for (const name of ["ImagePicker", "ImageManipulator", "encrypted-copies"]) {
    const directory = new Directory(Paths.cache, name);
    if (directory.exists) directory.delete();
  }
}

class DevicePhotoFiles implements PhotoFiles {
  private readonly directory = new Directory(Paths.document, "photos");

  private file(name: string): File {
    if (!/^[0-9a-f-]{36}\.photo$/.test(name)) throw new Error("Unexpected photo file name");
    return new File(this.directory, name);
  }

  async write(name: string, bytes: Uint8Array): Promise<void> {
    this.directory.create({ intermediates: true, idempotent: true });
    this.file(name).write(bytes);
  }

  async read(name: string): Promise<Uint8Array> {
    return this.file(name).bytes();
  }

  async remove(name: string): Promise<void> {
    const file = this.file(name);
    if (file.exists) file.delete();
  }

  async list(): Promise<string[]> {
    return this.directory.exists ? this.directory.list().map((entry) => entry.name) : [];
  }

  clear(): void {
    if (this.directory.exists) this.directory.delete();
  }
}

class EncryptedDeviceBackend implements VaultBackend {
  readonly kind = "encrypted_device" as const;
  readonly photos = new DevicePhotoFiles();
  private readonly keys = new SecureStoreAdapter();

  async presence(): Promise<VaultPresence> {
    clearTemporaryFiles();
    await deleteDatabase(STAGING_NAME);
    const key = await this.keys.retrieve(DB_KEY);
    const hasFile = databaseFile(DB_NAME).exists;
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

  /**
   * The key is stored before the finished database takes its final name, so
   * every crash point leaves either no vault or a complete, readable one.
   */
  async restore(fill: (db: VaultDatabase) => Promise<void>): Promise<VaultDatabase> {
    if ((await this.presence()) !== "none") throw new Error("A vault already exists on this device");
    this.photos.clear();
    const key = await Crypto.getRandomBytesAsync(KEY_LENGTH);
    const staging = new SqlCipherAdapter(undefined, STAGING_NAME);
    try {
      await staging.open(key);
      await fill(staging);
      await staging.close();
      await this.keys.store(DB_KEY, key);
      databaseFile(STAGING_NAME).rename(DB_NAME);
      const db = new SqlCipherAdapter();
      await db.open(key);
      return db;
    } catch (error) {
      await staging.close().catch(() => undefined);
      await deleteDatabase(STAGING_NAME);
      this.photos.clear();
      throw error;
    } finally {
      key.fill(0);
    }
  }

  async destroy(): Promise<void> {
    this.photos.clear();
    await deleteDatabase(DB_NAME);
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
