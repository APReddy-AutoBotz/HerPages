import { ageOn, civilDateOf, type CivilDate } from "@herpages/domain";
import type { PhotoFiles } from "@herpages/vault-archive";
import type { VaultStore } from "@herpages/vault-core";
import type { VaultDatabase } from "@herpages/vault-port";
import { childBackend, childrenHere, deviceBackend } from "./backend";
import { openNotebook, type OpenVault } from "./notebook";

/** What the guardian's own notebook knows about a child. `id` is the random one the service uses for her. */
export interface Child {
  id: string;
  name: string;
  birthDate: CivilDate;
  /** The last word from HerPages was that this adult isn't, or is no longer, confirmed as her guardian. */
  closed?: boolean;
}

const LIST = "children";
export const listChildren = async (own: VaultStore): Promise<Child[]> => (await own.getSetting<Child[]>(LIST)) ?? [];
export async function keepChild(own: VaultStore, child: Child): Promise<void> {
  await own.setSetting(LIST, [...(await listChildren(own)).filter((c) => c.id !== child.id), child]);
}
/** Deletes her Pages on this phone, then forgets her. */
export async function forgetChild(own: VaultStore, id: string): Promise<void> {
  await deleteChild(id);
  await own.setSetting(LIST, (await listChildren(own)).filter((c) => c.id !== id));
}

/** From 18 on, looking after her Pages has ended here, whatever the service says and even without a connection. */
export const isGrown = (birthDate: CivilDate) => (ageOn(birthDate, civilDateOf(new Date())) ?? 0) >= 18;
export const mayOpen = (child: Child) => !child.closed && !isGrown(child.birthDate);

interface Loan {
  vault: Promise<OpenVault>;
  /** Give it back. The last one closes it. */
  done: () => Promise<void>;
}
/** One connection for each notebook, however many screens and backups want it at the same time. */
const inUse = new Map<string, { vault: Promise<OpenVault>; users: number }>();

export function borrowChild(id: string): Loan {
  let entry = inUse.get(id);
  if (!entry) {
    const backend = childBackend(id);
    entry = { vault: backend.open().then((db) => openNotebook(db, backend.photos)), users: 0 };
    inUse.set(id, entry);
  }
  const mine = entry;
  mine.vault.catch(() => { if (inUse.get(id) === mine) inUse.delete(id); });
  mine.users += 1;
  return {
    vault: mine.vault,
    async done() {
      mine.users -= 1;
      // After a lock somebody may have opened it anew. That one is not ours to close.
      if (mine.users === 0 && inUse.get(id) === mine) await closeChild(id);
    },
  };
}
export async function withChild<T>(id: string, work: (vault: OpenVault) => Promise<T>): Promise<T> {
  const { vault, done } = borrowChild(id);
  try {
    return await work(await vault);
  } finally {
    await done();
  }
}

async function closeChild(id: string): Promise<void> {
  const known = inUse.get(id);
  inUse.delete(id);
  // The browser demo keeps its memory, as it does for her own notebook.
  if (deviceBackend.kind === "encrypted_device") await (await known?.vault.catch(() => null))?.store.close();
}
/** When the phone is locked, whatever still reads them. */
export const closeChildren = async () => void (await Promise.all([...inUse.keys()].map(closeChild)));
export async function deleteChild(id: string): Promise<void> {
  await closeChild(id);
  await childBackend(id).destroy();
}
export const deleteChildren = async () => void (await Promise.all((await childrenHere()).map(deleteChild)));
export const childIsHere = async (id: string) => (await childBackend(id).presence()) === "present";

/** Fills a child's empty place on this phone from her backup. Keeps nothing if that fails. */
export async function restoreChild(id: string, fill: (target: { db: VaultDatabase; photos: PhotoFiles }) => Promise<void>): Promise<void> {
  const backend = childBackend(id);
  const db = await backend.restore((target) => fill({ db: target, photos: backend.photos }));
  if (backend.kind === "encrypted_device") await db.close();
}
