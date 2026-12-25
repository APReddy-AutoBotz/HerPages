import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { VaultStore } from "@herpages/vault-core";
import { NodeSqliteDatabase } from "@herpages/vault-core/testing";
import { NodeAeadProvider } from "@herpages/vault-native/testing";
import { ArchiveError, beginRecovery, checkArchive, confirmRecovery, getRecovery, linesOf, PhotoVault, restoreArchive, splitWords, wordsToSecret, writeArchive, type PendingRecovery, type PhotoFiles } from "../index.js";

const aead = new NodeAeadProvider();
const deps = { aead, newId: () => randomUUID(), now: () => new Date("2026-12-25T10:00:00Z") };

class MemoryFiles implements PhotoFiles {
  readonly files = new Map<string, Uint8Array>();
  async write(name: string, bytes: Uint8Array) {
    this.files.set(name, bytes);
  }
  async read(name: string) {
    const file = this.files.get(name);
    if (!file) throw new Error("missing");
    return file;
  }
  async remove(name: string) {
    this.files.delete(name);
  }
  async list() {
    return [...this.files.keys()];
  }
}

const rightAnswers = (pending: PendingRecovery) => pending.ask.map((position) => pending.words[position - 1]!);

async function filledVault() {
  const db = new NodeSqliteDatabase();
  const store = await VaultStore.open(db, deps);
  const files = new MemoryFiles();
  const photos = new PhotoVault(store, files, aead, deps.newId);
  const page = await store.createPage({ title: "రాత్రి రైలు", body: "canary-body 🌧", occurredOn: "1975-02-03", tags: ["travel"], isMilestone: true });
  await photos.add(page.id, new TextEncoder().encode("canary-photo"), "image/jpeg", "A train at night");
  const goal = await store.createGoal({ title: "Write weekly", reason: "", area: "making", targetDate: null });
  await store.addGoalStep(goal.id, "Clear the table");
  const pending = await beginRecovery(store, aead, deps.newId);
  expect(await confirmRecovery(store, pending, rightAnswers(pending), deps.now())).toBe(true);
  return { db, store, files, photos, page, words: pending.words.join(" ") };
}

async function exportLines(vault: { store: VaultStore; files: PhotoFiles }) {
  const lines: string[] = [];
  await writeArchive(vault.store, vault.files, deps, async (line) => void lines.push(line));
  return lines;
}

const source = (lines: string[]) => linesOf(lines.map((line) => new TextEncoder().encode(line)));
const problemOf = (work: Promise<unknown>) =>
  work.then(
    () => "none",
    (error: unknown) => (error instanceof ArchiveError ? error.problem : String(error)),
  );

describe("encrypted archive (TST-006, TST-009)", () => {
  let vault: Awaited<ReturnType<typeof filledVault>>;
  let lines: string[];
  beforeEach(async () => {
    vault = await filledVault();
    lines = await exportLines(vault);
  });

  it("restores everything on a clean device with only the file and the words", async () => {
    const files = new MemoryFiles();
    // Numbered, capitalised and spread over lines, the way people copy them.
    const typed = vault.words.split(" ").map((word, i) => `${i + 1}. ${word.toUpperCase()}`).join("\n");
    const { store, summary } = await restoreArchive(source(lines), typed, { db: new NodeSqliteDatabase(), photos: files }, deps);
    expect(summary).toEqual({ createdAt: "2026-12-25T10:00:00.000Z", pages: 1, photos: 1 });
    expect(await store.listPages({ query: "రైలు" })).toEqual([vault.page]);
    expect((await store.listGoals())[0]?.steps[0]?.title).toBe("Clear the table");
    const [media] = await store.listMedia(vault.page.id);
    const photo = await new PhotoVault(store, files, aead, deps.newId).read(media!);
    expect(new TextDecoder().decode(photo)).toBe("canary-photo");
    // The same words keep working for copies made on the new phone.
    const again = await exportLines({ store, files });
    expect((await checkArchive(source(again), vault.words, aead)).pages).toBe(1);
  });

  it("contains no readable private text and no recovery words", () => {
    const text = lines.join("");
    expect(text).not.toMatch(/canary|Write weekly|image\/jpeg|travel/);
    expect(text).not.toContain(vault.words.split(" ").slice(0, 2).join(" "));
    expect(text).toContain("24 recovery words");
  });

  it("refuses other words without importing anything", async () => {
    const other = await beginRecovery(vault.store, aead, deps.newId);
    const files = new MemoryFiles();
    const attempt = restoreArchive(source(lines), other.words.join(" "), { db: new NodeSqliteDatabase(), photos: files }, deps);
    expect(await problemOf(attempt)).toBe("wrong_words");
    expect(files.files.size).toBe(0);
  });

  it("refuses files that are cut off, edited, reordered, duplicated or mixed", async () => {
    const check = (changed: string[]) => problemOf(checkArchive(source(changed), vault.words, aead));
    const other = await exportLines(vault);
    expect(await check(lines.slice(0, -1))).toBe("incomplete");
    expect(await check([...lines.slice(0, -1), lines.at(-1)!.slice(0, 80)])).toBe("incomplete");
    const edited = JSON.parse(lines[4]!) as { ciphertext_b64: string };
    edited.ciphertext_b64 = `${edited.ciphertext_b64[0] === "A" ? "B" : "A"}${edited.ciphertext_b64.slice(1)}`;
    expect(await check(lines.with(4, `${JSON.stringify(edited)}\n`))).toBe("damaged");
    expect(await check(lines.with(3, lines[4]!).with(4, lines[3]!))).toBe("damaged");
    expect(await check([...lines.slice(0, 4), lines[3]!, ...lines.slice(4)])).toBe("damaged");
    expect(await check(lines.toSpliced(3, 1))).toBe("damaged");
    expect(await check(lines.with(3, other[3]!))).toBe("damaged");
    expect(await check(["just a text file"])).toBe("not_archive");
    expect(await check([lines[0]!.replace('"version":1', '"version":2'), ...lines.slice(1)])).toBe("newer_version");
  });

  it("will not restore over an existing vault", async () => {
    await expect(restoreArchive(source(lines), vault.words, { db: vault.db, photos: new MemoryFiles() }, deps)).rejects.toThrow("empty database");
    expect(await vault.store.countPages()).toBe(1);
  });

  it("reads the same archive however the file is cut into chunks", async () => {
    const bytes = new TextEncoder().encode(lines.join(""));
    const chunks = Array.from({ length: Math.ceil(bytes.length / 777) }, (_, i) => bytes.slice(i * 777, (i + 1) * 777));
    expect((await checkArchive(linesOf(chunks), vault.words, aead)).photos).toBe(1);
  });
});

describe("recovery words", () => {
  it("saves nothing until the right words are repeated, and never stores the words", async () => {
    const store = await VaultStore.open(new NodeSqliteDatabase(), deps);
    const pending = await beginRecovery(store, aead, deps.newId);
    expect(pending.words).toHaveLength(24);
    expect(new Set(pending.ask).size).toBe(3);
    expect(await confirmRecovery(store, pending, ["wrong", "wrong", "wrong"], deps.now())).toBe(false);
    expect(await getRecovery(store)).toBeNull();
    await expect(writeArchive(store, new MemoryFiles(), deps, async () => undefined)).rejects.toThrow("Recovery words");
    await confirmRecovery(store, pending, rightAnswers(pending).map((word) => ` ${word.toUpperCase()} `), deps.now());
    const saved = await getRecovery(store);
    expect(Object.keys(saved ?? {}).sort()).toEqual(["epoch", "package", "provedAt", "recoveryKey", "rootKeyHex", "vaultId"]);
  });

  it("changing the words leaves older copies readable with the older words only", async () => {
    const vault = await filledVault();
    const old = await exportLines(vault);
    const next = await beginRecovery(vault.store, aead, deps.newId);
    await confirmRecovery(vault.store, next, rightAnswers(next), deps.now());
    const fresh = await exportLines(vault);
    expect(await problemOf(checkArchive(source(fresh), vault.words, aead))).toBe("wrong_words");
    expect(await problemOf(checkArchive(source(fresh), next.words.join(" "), aead))).toBe("none");
    expect(await problemOf(checkArchive(source(old), vault.words, aead))).toBe("none");
  });

  it("explains what is wrong with mistyped words", async () => {
    const list = splitWords((await filledVault()).words);
    expect(wordsToSecret(list.slice(1).join(" "))).toEqual({ problem: "count", found: 23 });
    expect(wordsToSecret(list.with(2, "hazelnutt").join(" "))).toEqual({ problem: "unknown", words: ["hazelnutt"] });
    expect(wordsToSecret(Array.from({ length: 24 }, () => "zoo").join(" "))).toEqual({ problem: "checksum" });
  });
});

describe("photos (TST-004, TST-007)", () => {
  it("stores only ciphertext and clears files with the Page", async () => {
    const { store, files, photos, page } = await filledVault();
    const [name, file] = [...files.files][0]!;
    expect(name).toMatch(/^[0-9a-f-]{36}\.photo$/);
    expect(Buffer.from(file).toString("latin1")).not.toContain("canary");
    await photos.removePage(page.id);
    expect(files.files.size).toBe(0);
    expect(await store.listMedia(null)).toEqual([]);
  });

  it("clears leftovers from a crash and refuses a swapped file", async () => {
    const { store, files, photos, page } = await filledVault();
    await files.write(`${randomUUID()}.photo`, new Uint8Array(40));
    expect(await photos.sweep()).toBe(1);
    const second = await photos.add(page.id, new Uint8Array([1, 2, 3]), "image/jpeg", "");
    const first = (await store.listMedia(page.id)).find((media) => media.id !== second.id)!;
    await files.write(first.fileName, await files.read(second.fileName));
    await expect(photos.read(first)).rejects.toThrow();
  });

  it("removes the file again when the record cannot be saved", async () => {
    const { files, photos } = await filledVault();
    await expect(photos.add(randomUUID(), new Uint8Array([1]), "image/jpeg", "")).rejects.toThrow();
    expect(files.files.size).toBe(1);
  });
});
