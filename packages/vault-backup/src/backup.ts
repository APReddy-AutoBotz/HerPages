import type { VaultEnvelope } from "@herpages/contracts";
import {
  ArchiveError, getRecovery, linesOf, restoreArchive, rootKeyOf, seal, unlockRootKey, unseal, wordsToSecret, writeArchive,
  type ArchiveDeps, type ArchiveKey, type ArchiveSummary, type PhotoFiles, type RecoveryRecord,
} from "@herpages/vault-archive";
import type { VaultStore, VaultStoreDeps } from "@herpages/vault-core";
import { bytesToHex, type AeadProvider } from "@herpages/vault-native/crypto";
import type { VaultDatabase } from "@herpages/vault-port";
import { recoveryKeyOf } from "./phone.js";
import { type BackupService, ServiceRefusal } from "./service.js";

/**
 * A backup is the same encrypted archive a person can save as a file, cut into pieces, with
 * photos stored once and shared by later backups. A small index lists the pieces in order.
 * The service sees random ids, sizes and hashes of ciphertext.
 */
const FORMAT = "herpages-backup";
const VERSION = 1;
const INDEX_PURPOSE = "backup_index_v1";
const PIECE_BYTES = 4 * 1024 * 1024;
const OBJECTS_PER_CALL = 100;
/** Links are renewed this long before they end, so a slow phone never uses a dead one. */
const RENEW_BEFORE_MS = 2 * 60_000;
const META_KEY = "backup";

/** Kept in the vault, so a service that hands back an older backup is noticed. */
export interface BackupState {
  sequence: number;
  snapshotId: string;
  savedAt: string;
}

export interface SnapshotInfo {
  snapshot_id: string;
  sequence: number;
  state: "finalized" | "conflict";
  key_epoch: number;
  bytes: number;
  finalized_at: string;
}

interface Descriptor {
  object_id: string;
  byte_length: number;
  ciphertext_sha256: string;
}

interface Index {
  sequence: number;
  created_at: string;
  recovery_key: string;
  pieces: string[];
}

interface Grant {
  object_id: string;
  url: string;
  expires_at: string;
}
interface DownloadGrant extends Grant, Omit<Descriptor, "object_id"> {
  is_manifest: boolean;
}

export type BackupResult =
  | { state: "saved"; sequence: number; summary: ArchiveSummary; uploadedBytes: number }
  /**
   * Another phone saved a backup this one has not seen. Nothing is overwritten. `kept` says
   * whether this phone's copy also reached the service, beside the other one.
   */
  | { state: "conflict"; kept: boolean }
  /** The vault changed hands: new recovery words come first. */
  | { state: "needs_new_keys" };

interface VaultInfo {
  vault_id: string;
  must_rotate: boolean;
  key_epoch: number;
  current_sequence: number;
}

export const getBackupState = (store: VaultStore) => store.getMeta<BackupState>(META_KEY);

/** Registers this vault with the service. Needs recovery words that were already proved. */
export async function connectVault(store: VaultStore, service: BackupService, subjectId: string): Promise<void> {
  const recovery = await provenRecovery(store);
  await service.call({ method: "POST", path: "/v1/vaults", body: {
    vault_id: recovery.vaultId, subject_id: subjectId, recovery_key: recovery.recoveryKey, key_epoch: recovery.epoch } });
  // Backup may have been on before and erased since. The new one starts from nothing.
  await store.setMeta(META_KEY, null);
}

export async function backUp(
  store: VaultStore, photos: PhotoFiles, service: BackupService, deps: ArchiveDeps, deviceId: string,
  /** The person saw the conflict and chose this phone's version as the newest one. */
  options: { afterOtherPhone?: boolean } = {},
): Promise<BackupResult> {
  const recovery = await provenRecovery(store);
  const vault = `/v1/vaults/${recovery.vaultId}`;
  const known = (await getBackupState(store))?.sequence ?? 0;
  const here = (await service.call<{ items: VaultInfo[] }>({ method: "GET", path: "/v1/vaults", signed: false }))
    .items.find((item) => item.vault_id === recovery.vaultId);
  if (!here) throw new ServiceRefusal("FORBIDDEN", "This vault is not connected to the account");
  if (here.must_rotate && recovery.epoch <= here.key_epoch) return { state: "needs_new_keys" };
  // She got new words since. The service has to know before anything is locked with them,
  // or a new phone could not use them.
  if (recovery.epoch > here.key_epoch) await announceNewKeys(store, service);
  if (here.current_sequence > known && !options.afterOtherPhone) return { state: "conflict", kept: false };
  if (here.current_sequence < known) throw new RollbackError();
  const parent = here.current_sequence;

  // Everything is encrypted before the first request, so an interruption leaves nothing half-made here.
  const local = new Map<string, { descriptor: Descriptor; read: () => Promise<Uint8Array> }>();
  const addBytes = async (bytes: Uint8Array) => {
    const object_id = deps.newId();
    local.set(object_id, { descriptor: await describe(deps.aead, object_id, bytes), read: async () => bytes });
    return object_id;
  };
  const pieces: string[] = [];
  let pending: string[] = [];
  let pendingBytes = 0;
  const flush = async () => {
    if (pending.length === 0) return;
    pieces.push(await addBytes(new TextEncoder().encode(pending.join(""))));
    pending = [];
    pendingBytes = 0;
  };
  const summary = await writeArchive(store, photos, deps, async (line) => {
    // Archive text is plain ASCII, so characters are bytes. A long line is cut anywhere.
    for (let at = 0; at < line.length; ) {
      const part = line.slice(at, at + PIECE_BYTES - pendingBytes);
      pending.push(part);
      pendingBytes += part.length;
      at += part.length;
      if (pendingBytes >= PIECE_BYTES) await flush();
    }
  }, (photo) => {
    local.set(photo.id, {
      descriptor: { object_id: photo.id, byte_length: photo.byteLength, ciphertext_sha256: photo.sha256 },
      read: () => photos.read(`${photo.id}.photo`),
    });
  });
  await flush();

  const index: Index = { sequence: parent + 1, created_at: summary.createdAt, recovery_key: recovery.recoveryKey, pieces };
  const rootKey = rootKeyOf(recovery);
  const sealedIndex = await seal(deps.aead, rootKey, new TextEncoder().encode(JSON.stringify(index)),
    { vaultId: recovery.vaultId, keyEpoch: recovery.epoch, objectId: deps.newId(), purpose: INDEX_PURPOSE });
  rootKey.fill(0);
  const manifestId = await addBytes(new TextEncoder().encode(
    JSON.stringify({ format: FORMAT, version: VERSION, recovery: recovery.package, index: sealedIndex })));

  const snapshotId = deps.newId();
  const snapshot = `${vault}/snapshots/${snapshotId}`;
  try {
    await service.call({ method: "POST", path: `${vault}/snapshots`, body: { snapshot_id: snapshotId, device_id: deviceId, expected_sequence: parent } });
  } catch (error) {
    if (isConflict(error)) return { state: "conflict", kept: false };
    throw error;
  }

  let uploadedBytes = 0;
  const all = [...local.keys()];
  for (let i = 0; i < all.length; i += OBJECTS_PER_CALL) {
    const objects = all.slice(i, i + OBJECTS_PER_CALL).map((id) => local.get(id)!.descriptor);
    const ask = async () => {
      const { grants } = await service.call<{ grants: Grant[] }>({ method: "POST", path: `${snapshot}/upload-grants`, body: { objects } });
      return new Map(grants.map((grant) => [grant.object_id, grant]));
    };
    let grants = await ask();
    // Only what the service does not have yet, which is why later backups are small.
    for (const id of [...grants.keys()]) {
      if (endsSoon(grants.get(id), deps.now())) grants = await ask();
      const grant = grants.get(id);
      const object = local.get(id);
      if (!grant || !object) throw new Error("The service changed what it asked for");
      await service.put(grant.url, await object.read());
      uploadedBytes += object.descriptor.byte_length;
    }
  }

  for (;;) {
    let receipt: { state: string; sequence: number };
    try {
      // The same key each time: if an answer was lost, asking again returns it.
      receipt = await service.call({ method: "POST", path: `${snapshot}/finalize`, key: `finalize-${snapshotId}`,
        body: { expected_sequence: parent, encrypted_manifest_object_id: manifestId } });
    } catch (error) {
      if (isConflict(error)) return { state: "conflict", kept: true };
      throw error;
    }
    if (receipt.state !== "finalized") continue; // The service still has files to check.
    await store.setMeta(META_KEY, { sequence: receipt.sequence, snapshotId, savedAt: summary.createdAt } satisfies BackupState);
    return { state: "saved", sequence: receipt.sequence, summary, uploadedBytes };
  }
}

const isConflict = (error: unknown) => error instanceof ServiceRefusal && error.code === "CONFLICT";
const endsSoon = (grant: Grant | undefined, now: Date) =>
  !grant || new Date(grant.expires_at).getTime() - now.getTime() < RENEW_BEFORE_MS;

export async function listBackups(service: BackupService, vaultId: string): Promise<SnapshotInfo[]> {
  return (await service.call<{ items: SnapshotInfo[] }>({ method: "GET", path: `/v1/vaults/${vaultId}/snapshots` })).items;
}

/** The service is offering something older than, or other than, what it claims. */
export class RollbackError extends Error {
  constructor() {
    super("The backup service does not have the backup it should have");
    this.name = "RollbackError";
  }
}

/** Opens a backup into an empty database. On any error the caller deletes the new database. */
export async function restoreBackup(
  service: BackupService,
  from: { vaultId: string; snapshot: Pick<SnapshotInfo, "snapshot_id" | "sequence">; key: string | Uint8Array },
  target: { db: VaultDatabase; photos: PhotoFiles },
  deps: ArchiveDeps & VaultStoreDeps,
): Promise<{ store: VaultStore; summary: ArchiveSummary }> {
  const ask = async () => {
    const { grants } = await service.call<{ grants: DownloadGrant[] }>({ method: "POST",
      path: `/v1/vaults/${from.vaultId}/snapshots/${from.snapshot.snapshot_id}/download-grants` });
    return new Map(grants.map((grant) => [grant.object_id, grant]));
  };
  let byId = await ask();
  const fetchObject = async (id: string) => {
    if (byId.has(id) && endsSoon(byId.get(id), deps.now())) byId = await ask();
    const grant = byId.get(id);
    if (!grant) throw new ArchiveError("incomplete");
    const bytes = await service.get(grant.url);
    if (bytesToHex(await deps.aead.sha256(bytes)) !== grant.ciphertext_sha256) throw new ArchiveError("damaged");
    return bytes;
  };

  const manifest = [...byId.values()].find((grant) => grant.is_manifest);
  if (!manifest) throw new ArchiveError("incomplete");
  const { index, key } = await openIndex(await fetchObject(manifest.object_id), from.vaultId, from.key, deps.aead);
  // The number is inside the encrypted part, so the service cannot relabel an old backup.
  if (index.sequence !== from.snapshot.sequence) throw new RollbackError();

  const pieces = async function* () {
    for (const id of index.pieces) yield await fetchObject(id);
  };
  const restored = await restoreArchive(linesOf(pieces()), key, { ...target, fetchPhoto: fetchObject }, deps);
  if (typeof key !== "string") key.rootKey.fill(0);
  await restored.store.setMeta(META_KEY, {
    sequence: index.sequence, snapshotId: from.snapshot.snapshot_id, savedAt: index.created_at } satisfies BackupState);
  return restored;
}

/**
 * After the person proved new words, tells the service the vault has new keys. Every other
 * phone has to be approved again before it can read anything newer.
 */
export async function announceNewKeys(store: VaultStore, service: BackupService): Promise<void> {
  const recovery = await provenRecovery(store);
  await service.call({ method: "POST", path: `/v1/vaults/${recovery.vaultId}/rotate`,
    body: { key_epoch: recovery.epoch, recovery_key: recovery.recoveryKey } });
}

async function openIndex(bytes: Uint8Array, vaultId: string, key: string | Uint8Array, aead: AeadProvider): Promise<{ index: Index; key: ArchiveKey }> {
  const file = JSON.parse(new TextDecoder().decode(bytes)) as { format?: string; version?: number; recovery: VaultEnvelope; index: VaultEnvelope };
  if (file.format !== FORMAT) throw new ArchiveError("not_archive");
  if (file.version !== VERSION) throw new ArchiveError("newer_version");
  let rootKey: Uint8Array;
  let provenKey: string | null = null;
  if (typeof key === "string") {
    const words = wordsToSecret(key);
    if (!("secret" in words)) throw new ArchiveError("wrong_words");
    provenKey = recoveryKeyOf(words.secret);
    rootKey = await unlockRootKey(aead, file.recovery, words.secret).catch((cause: unknown) => {
      throw new ArchiveError("wrong_words", { cause });
    });
    words.secret.fill(0);
  } else rootKey = key.slice(); // The caller's key stays the caller's.

  const opened = await unseal(aead, rootKey, file.index, { vaultId, keyEpoch: file.recovery.key_epoch, purpose: INDEX_PURPOSE })
    .catch((cause: unknown) => {
      throw new ArchiveError("damaged", { cause });
    });
  const index = JSON.parse(new TextDecoder().decode(opened)) as Index;
  if (provenKey !== null && provenKey !== index.recovery_key) throw new ArchiveError("damaged");
  return { index, key: { rootKey, recoveryKey: index.recovery_key } };
}

async function describe(aead: AeadProvider, object_id: string, bytes: Uint8Array): Promise<Descriptor> {
  return { object_id, byte_length: bytes.length, ciphertext_sha256: bytesToHex(await aead.sha256(bytes)) };
}

async function provenRecovery(store: VaultStore): Promise<RecoveryRecord> {
  const recovery = await getRecovery(store);
  if (!recovery) throw new Error("Recovery words must be set up and proved before any backup");
  return recovery;
}
