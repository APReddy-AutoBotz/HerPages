import { VaultEnvelope } from "@herpages/contracts";
import { PORTABLE_TABLES, SCHEMA_VERSION, VaultStore, type VaultStoreDeps } from "@herpages/vault-core";
import { bytesToHex, KEY_LENGTH, type AeadProvider } from "@herpages/vault-native/crypto";
import type { VaultDatabase } from "@herpages/vault-port";
import { photoFileName, type PhotoFiles } from "./photos.js";
import { wordsToSecret } from "./recovery-words.js";
import { recoveryKeyOf } from "./recovery-proof.js";
import { getRecovery, rootKeyOf, saveRecovery, unlockRootKey } from "./recovery.js";
import { purposeOf, seal, unseal } from "./sealed.js";

/**
 * Archive format 1, described in docs/04-trust/ARCHIVE_FORMAT.md. One JSON value
 * per line, so neither writing nor reading needs the whole archive in memory:
 * header, recovery package, archive key, record batches, photos, manifest.
 * The manifest comes last and lists every object, so a cut-off, reordered or
 * edited file is always refused.
 */
export const ARCHIVE_VERSION = 1;
const FORMAT = "herpages-archive";
const PURPOSE = { key: "archive_key_v1", records: "archive_records_v1", photo: "archive_photo_v1", manifest: "archive_manifest_v1" } as const;

const INSTRUCTIONS = [
  "This file is an encrypted copy of someone's HerPages. It is unreadable without their 24 recovery words.",
  "To open it: install HerPages, choose 'Open a saved copy', pick this file and type the 24 words.",
  "HerPages cannot open it without the words, and cannot send new ones.",
  "The format is documented at https://github.com/APReddy-AutoBotz/HerPages/blob/main/docs/04-trust/ARCHIVE_FORMAT.md",
].join(" ");

export interface ArchiveSummary {
  createdAt: string;
  pages: number;
  photos: number;
}

interface Header {
  format: string;
  version: number;
  created_at: string;
  instructions: string;
}

interface Manifest {
  schema_version: number;
  created_at: string;
  counts: Record<string, number>;
  /** `photo_file`: not in this file, but stored beside it. Only backups use that. */
  objects: { id: string; kind: "records" | "photo" | "photo_file"; sha256: string }[];
}

/** An encrypted photo file as it lies on the phone. */
export interface PhotoFileRef {
  id: string;
  sha256: string;
  byteLength: number;
}

/** What opens a copy: the words a person typed, or the vault key another phone passed on. */
export type ArchiveKey = string | { rootKey: Uint8Array; recoveryKey: string };

export type ArchiveProblem = "not_archive" | "newer_version" | "wrong_words" | "damaged" | "incomplete";

export class ArchiveError extends Error {
  constructor(
    readonly problem: ArchiveProblem,
    options?: ErrorOptions,
  ) {
    super(`Archive problem: ${problem}`, options);
    this.name = "ArchiveError";
  }
}

export interface ArchiveDeps {
  aead: AeadProvider;
  newId: () => string;
  now: () => Date;
}

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const decode = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));

export async function writeArchive(store: VaultStore, photos: PhotoFiles, deps: ArchiveDeps, write: (line: string) => Promise<void>, leavePhotosBeside?: (photo: PhotoFileRef) => void): Promise<ArchiveSummary> {
  const recovery = await getRecovery(store);
  if (!recovery) throw new Error("Recovery words must be set up before exporting");
  const { aead, newId } = deps;
  const createdAt = deps.now().toISOString();
  const context = { vaultId: recovery.vaultId, keyEpoch: recovery.epoch };
  const line = (value: unknown) => write(`${JSON.stringify(value)}\n`);
  const rootKey = rootKeyOf(recovery);
  const archiveKey = await aead.randomBytes(KEY_LENGTH);
  try {
    const header: Header = { format: FORMAT, version: ARCHIVE_VERSION, created_at: createdAt, instructions: INSTRUCTIONS };
    await line(header);
    await line(recovery.package);
    await line(await seal(aead, rootKey, archiveKey, { ...context, objectId: newId(), purpose: PURPOSE.key }));

    const manifest: Manifest = { schema_version: SCHEMA_VERSION, created_at: createdAt, counts: {}, objects: [] };
    const add = async (kind: "records" | "photo", id: string, bytes: Uint8Array) => {
      const envelope = await seal(aead, archiveKey, bytes, { ...context, objectId: id, purpose: PURPOSE[kind] });
      manifest.objects.push({ id, kind, sha256: envelope.ciphertext_sha256 });
      await line(envelope);
    };

    await store.snapshot(async (rowsOf) => {
      const photoFiles: string[] = [];
      for (const table of PORTABLE_TABLES) {
        manifest.counts[table] = 0;
        for await (const rows of rowsOf(table)) {
          manifest.counts[table] += rows.length;
          if (table === "media") photoFiles.push(...rows.map((row) => String(row.file_name)));
          await add("records", newId(), encode({ table, rows }));
        }
      }
      // A photo travels as its already encrypted file; its key is in the media record.
      for (const name of photoFiles) {
        const id = name.replace(/\.photo$/, "");
        const bytes = await photos.read(name);
        if (!leavePhotosBeside) {
          await add("photo", id, bytes);
          continue;
        }
        const sha256 = bytesToHex(await aead.sha256(bytes));
        manifest.objects.push({ id, kind: "photo_file", sha256 });
        leavePhotosBeside({ id, sha256, byteLength: bytes.length });
      }
    });
    await line(await seal(aead, archiveKey, encode(manifest), { ...context, objectId: newId(), purpose: PURPOSE.manifest }));
    return { createdAt, pages: manifest.counts.pages ?? 0, photos: manifest.counts.media ?? 0 };
  } finally {
    archiveKey.fill(0);
    rootKey.fill(0);
  }
}

interface Handlers {
  records(table: string, rows: unknown): Promise<void>;
  photo(name: string, bytes: Uint8Array): Promise<void>;
}

interface OpenedArchive {
  recovery: VaultEnvelope;
  rootKey: Uint8Array;
  recoveryKey: string;
  /** Authenticates everything; throws ArchiveError. Data already handed out must be dropped if it throws. */
  read(handlers: Handlers): Promise<{ summary: ArchiveSummary; manifest: Manifest }>;
}

async function openArchive(lines: AsyncIterable<string>, key: ArchiveKey, aead: AeadProvider): Promise<OpenedArchive> {
  const iterator = lines[Symbol.asyncIterator]();
  const next = async (): Promise<unknown> => {
    const { done, value } = await iterator.next();
    if (done) throw new ArchiveError("incomplete");
    return parseLine(value);
  };

  const header = (await next().catch(() => null)) as Header | null;
  if (header?.format !== FORMAT) throw new ArchiveError("not_archive");
  if (header.version !== ARCHIVE_VERSION) throw new ArchiveError("newer_version");

  const recovery = parseEnvelopeLine(await next());
  const { rootKey, recoveryKey } = await unlock(aead, recovery, key);

  const context = { vaultId: recovery.vault_id, keyEpoch: recovery.key_epoch };
  const open = (key: Uint8Array, envelope: VaultEnvelope, purpose: string) =>
    unseal(aead, key, envelope, { ...context, purpose }).catch((cause: unknown) => {
      throw new ArchiveError("damaged", { cause });
    });
  const archiveKey = await open(rootKey, parseEnvelopeLine(await next()), PURPOSE.key);

  return {
    recovery,
    rootKey,
    recoveryKey,
    async read(handlers) {
      const seen: Manifest["objects"] = [];
      const counts: Record<string, number> = {};
      let held: VaultEnvelope | null = null;
      // Hold one object back: only the last one can be the manifest.
      const handle = async (envelope: VaultEnvelope) => {
        const purpose = purposeOf(envelope);
        if (purpose !== PURPOSE.records && purpose !== PURPOSE.photo) throw new ArchiveError("damaged");
        const kind = purpose === PURPOSE.photo ? "photo" : "records";
        const bytes = await open(archiveKey, envelope, purpose);
        seen.push({ id: envelope.object_id, kind, sha256: envelope.ciphertext_sha256 });
        if (kind === "photo") return handlers.photo(photoFileName(envelope.object_id), bytes);
        const { table, rows } = decode(bytes) as { table: string; rows: unknown[] };
        counts[table] = (counts[table] ?? 0) + rows.length;
        return handlers.records(table, rows);
      };
      for (let step = await iterator.next(); !step.done; step = await iterator.next()) {
        if (step.value === "") continue;
        if (held) await handle(held);
        held = parseEnvelopeLine(parseLine(step.value));
      }
      if (!held || purposeOf(held) !== PURPOSE.manifest) throw new ArchiveError("incomplete");
      const manifest = decode(await open(archiveKey, held, PURPOSE.manifest)) as Manifest;
      archiveKey.fill(0);
      const inside = manifest.objects.filter((object) => object.kind !== "photo_file");
      const complete =
        inside.length === seen.length &&
        inside.every((object, i) => object.id === seen[i]?.id && object.kind === seen[i]?.kind && object.sha256 === seen[i]?.sha256) &&
        PORTABLE_TABLES.every((table) => (manifest.counts[table] ?? 0) === (counts[table] ?? 0));
      if (!complete) throw new ArchiveError("damaged");
      return { manifest, summary: { createdAt: manifest.created_at, pages: counts.pages ?? 0, photos: counts.media ?? 0 } };
    },
  };
}

async function unlock(aead: AeadProvider, recovery: VaultEnvelope, key: ArchiveKey) {
  if (typeof key !== "string") return { rootKey: key.rootKey.slice(), recoveryKey: key.recoveryKey };
  const words = wordsToSecret(key);
  if (!("secret" in words)) throw new ArchiveError("wrong_words");
  try {
    const rootKey = await unlockRootKey(aead, recovery, words.secret).catch((cause: unknown) => {
      throw new ArchiveError("wrong_words", { cause });
    });
    return { rootKey, recoveryKey: recoveryKeyOf(words.secret) };
  } finally {
    words.secret.fill(0);
  }
}

/** Reads and authenticates every byte without keeping anything. */
export async function checkArchive(lines: AsyncIterable<string>, words: string, aead: AeadProvider): Promise<ArchiveSummary> {
  const archive = await openArchive(lines, words, aead);
  const { summary, manifest } = await archive.read({ records: async () => undefined, photo: async () => undefined });
  archive.rootKey.fill(0);
  // A file someone keeps must hold its photos itself.
  if (manifest.objects.some((object) => object.kind === "photo_file")) throw new ArchiveError("incomplete");
  return summary;
}

/**
 * Restores into an empty database and empty photo folder. On any error the
 * caller deletes both; nothing outside them has been touched.
 */
export async function restoreArchive(
  lines: AsyncIterable<string>,
  key: ArchiveKey,
  target: { db: VaultDatabase; photos: PhotoFiles; fetchPhoto?: (id: string) => Promise<Uint8Array> },
  deps: ArchiveDeps & VaultStoreDeps,
): Promise<{ store: VaultStore; summary: ArchiveSummary }> {
  const archive = await openArchive(lines, key, deps.aead);
  // Records arrive before the manifest names their schema, so hold them until it is known.
  const batches: { table: string; rows: unknown }[] = [];
  const { manifest, summary } = await archive.read({
    records: async (table, rows) => void batches.push({ table, rows }),
    photo: (name, bytes) => target.photos.write(name, bytes),
  });
  if (!Number.isInteger(manifest.schema_version) || manifest.schema_version < 1) throw new ArchiveError("damaged");
  if (manifest.schema_version > SCHEMA_VERSION) throw new ArchiveError("newer_version");
  for (const object of manifest.objects) {
    if (object.kind !== "photo_file") continue;
    if (!target.fetchPhoto) throw new ArchiveError("incomplete");
    const bytes = await target.fetchPhoto(object.id);
    if (bytesToHex(await deps.aead.sha256(bytes)) !== object.sha256) throw new ArchiveError("damaged");
    await target.photos.write(photoFileName(object.id), bytes);
  }
  const store = await VaultStore.restore(target.db, deps, manifest.schema_version, async (insert) => {
    for (const { table, rows } of batches) await insert(table, rows);
  });
  await saveRecovery(store, {
    vaultId: archive.recovery.vault_id,
    epoch: archive.recovery.key_epoch,
    rootKeyHex: bytesToHex(archive.rootKey),
    package: archive.recovery,
    recoveryKey: archive.recoveryKey,
    provedAt: deps.now().toISOString(),
  });
  archive.rootKey.fill(0);
  return { store, summary };
}

/** Splits a byte stream into lines. Archive text is plain ASCII. */
export async function* linesOf(chunks: AsyncIterable<Uint8Array> | Iterable<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let parts: string[] = [];
  for await (const chunk of chunks) {
    const pieces = decoder.decode(chunk, { stream: true }).split("\n");
    parts.push(pieces[0] ?? "");
    for (let i = 1; i < pieces.length; i++) {
      yield parts.join("");
      parts = [pieces[i] ?? ""];
    }
  }
  const rest = parts.join("");
  if (rest) yield rest;
}

function parseLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch (cause) {
    // A cut-off file usually ends in the middle of a line.
    throw new ArchiveError("incomplete", { cause });
  }
}

function parseEnvelopeLine(value: unknown): VaultEnvelope {
  const parsed = VaultEnvelope.safeParse(value);
  if (!parsed.success) throw new ArchiveError("damaged");
  return parsed.data;
}
