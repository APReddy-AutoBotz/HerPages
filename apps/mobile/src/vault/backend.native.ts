import type { PhotoFiles } from "@herpages/vault-archive";
import { SecureStoreAdapter, SqlCipherAdapter, KEY_LENGTH } from "@herpages/vault-native";
import type { VaultDatabase } from "@herpages/vault-port";
import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as LocalAuthentication from "expo-local-authentication";
import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { Platform } from "react-native";
import type { VaultBackend, VaultPresence } from "./backend";
import { MemoryPhotoFiles } from "./memory-photo-files";
import { opensWithoutACheck } from "./phone-lock";

export { MemoryPhotoFiles };
export type { VaultBackend, VaultPresence } from "./backend";

/** Each notebook has a file, a key and a photo folder of its own. */
interface Place {
  database: string;
  key: string;
  staging: string;
  photos: string;
}
const OWN: Place = { database: SqlCipherAdapter.DATABASE_NAME, key: "herpages_vault_db_key", staging: "herpages_restore.db", photos: "photos" };
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const placeOf = (id: string): Place => {
  if (!new RegExp(`^${UUID}$`).test(id)) throw new Error("Unexpected notebook name");
  return { database: `herpages_child_${id}.db`, key: `herpages_child_key_${id}`, staging: `herpages_child_restore_${id}.db`, photos: `photos-${id}` };
};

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
  private readonly directory: Directory;

  constructor(folder: string) {
    this.directory = new Directory(Paths.document, folder);
  }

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
  readonly photos: DevicePhotoFiles;
  private readonly keys = new SecureStoreAdapter();

  constructor(private readonly place: Place) {
    this.photos = new DevicePhotoFiles(place.photos);
  }

  private database(): SqlCipherAdapter {
    return new SqlCipherAdapter(undefined, this.place.database);
  }

  async presence(): Promise<VaultPresence> {
    if (this.place === OWN) clearTemporaryFiles();
    await deleteDatabase(this.place.staging);
    const key = await this.keys.retrieve(this.place.key);
    const hasFile = databaseFile(this.place.database).exists;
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
      await this.keys.store(this.place.key, key);
      const db = this.database();
      await db.open(key);
      return db;
    } finally {
      key.fill(0);
    }
  }

  /**
   * A phone with no code, pattern, fingerprint or face set up asks nobody anything. This is what the phone says when
   * it is asked what is set up, and it is for the words on the screens. An iPhone that cannot answer reads the same,
   * so `unlock` never opens on this alone.
   */
  async opensForAnyone(): Promise<boolean> {
    return (await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE;
  }

  async unlock(prompt: string): Promise<VaultDatabase | null> {
    // The phone is asked every time. What its answer means for the notebook is in phone-lock.ts.
    let answer: LocalAuthentication.LocalAuthenticationResult;
    try {
      answer = await LocalAuthentication.authenticateAsync({ promptMessage: prompt });
    } catch {
      // The phone could not put its question at all. Nobody was checked, so nothing opens.
      return null;
    }
    if (!answer.success) {
      const nothingSetUp = await this.opensForAnyone().catch(() => false);
      if (!opensWithoutACheck(Platform.OS, answer.error, nothingSetUp)) return null;
    }
    return this.open();
  }

  async open(): Promise<VaultDatabase> {
    const key = await this.keys.retrieve(this.place.key);
    if (!key) throw new Error("The vault key is missing");
    try {
      const db = this.database();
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
    const staging = new SqlCipherAdapter(undefined, this.place.staging);
    try {
      await staging.open(key);
      await fill(staging);
      await staging.close();
      await this.keys.store(this.place.key, key);
      databaseFile(this.place.staging).rename(this.place.database);
      const db = this.database();
      await db.open(key);
      return db;
    } catch (error) {
      await staging.close().catch(() => undefined);
      await deleteDatabase(this.place.staging);
      this.photos.clear();
      throw error;
    } finally {
      key.fill(0);
    }
  }

  async destroy(): Promise<void> {
    this.photos.clear();
    await deleteDatabase(this.place.database);
    await this.keys.delete(this.place.key);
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

export const deviceBackend: VaultBackend = new EncryptedDeviceBackend(OWN);
export const childBackend = (id: string): VaultBackend => new EncryptedDeviceBackend(placeOf(id));

/** Read from the files themselves, so that deleting everything finds them even when the list of children can't be read. */
export async function childrenHere(): Promise<string[]> {
  const directory = databaseFile("x").parentDirectory;
  if (!directory.exists) return [];
  return directory.list().flatMap((entry) => new RegExp(`^herpages_child_(${UUID})\\.db$`).exec(entry.name)?.[1] ?? []);
}
