import { getRecovery } from "@herpages/vault-archive";
import { type Account, type ChildStanding, getBackupState, listBackups, recoverWithWords, restoreBackup, ServiceRefusal } from "@herpages/vault-backup";
import type { VaultStore } from "@herpages/vault-core";
import { useRemote } from "@/online/requests";
import { type Child, childIsHere, isGrown, keepChild, listChildren, restoreChild, withChild } from "@/vault/children";
import { deps, type Profile, useStore } from "@/vault/vault-provider";

export interface ChildHere extends Child {
  /** Whether her notebook is on this phone. */
  here: boolean;
  grown: boolean;
}

/** Her name and birthday may have been changed in her own Pages, so those are asked first. */
export async function readChildren(own: VaultStore): Promise<ChildHere[]> {
  return Promise.all((await listChildren(own)).map(async (kept) => {
    const here = await childIsHere(kept.id);
    const profile = here ? await withChild(kept.id, ({ store }) => store.getSetting<Profile>("profile")).catch(() => null) : null;
    const child = profile?.birthDate ? { ...kept, name: profile.name, birthDate: profile.birthDate } : kept;
    return { ...child, here, grown: isGrown(child.birthDate) };
  }));
}

export async function readChild(own: VaultStore, id: string) {
  const child = (await readChildren(own)).find((c) => c.id === id) ?? null;
  const inside = child?.here ? await withChild(id, async ({ store }) => ({ recovery: await getRecovery(store), last: await getBackupState(store) })).catch(() => null) : null;
  return { child, recovery: inside?.recovery ?? null, last: inside?.last ?? null };
}

export const subjectOf = (standing: ChildStanding) => standing.backup.me.subject_id;

/** What the service says about every child, and a note of it for when there is no connection. */
export function useFamily(account: Account) {
  const { run } = useStore();
  return useRemote(async () => {
    const family = await account.family();
    await run(async (own) => {
      for (const child of await listChildren(own)) {
        const closed = family.children.find((c) => subjectOf(c) === child.id)?.state !== "active";
        if (closed !== Boolean(child.closed)) await keepChild(own, { ...child, closed });
      }
    });
    return family;
  });
}

/** Her words are checked on this phone; the service only learns that they were right. */
export async function bringBackChild(account: Account, id: string, vaultId: string, words: string): Promise<void> {
  const deviceId = await account.registerPhone();
  const service = await account.service();
  if (!(await recoverWithWords(words, vaultId, deviceId, service, deps))) throw new ServiceRefusal("FORBIDDEN", "Not her words");
  const [snapshot] = await listBackups(service, vaultId);
  if (!snapshot) throw new ServiceRefusal("FORBIDDEN", "Nothing was saved yet");
  await restoreChild(id, async (target) => void (await restoreBackup(service, { vaultId, snapshot, key: words }, target, deps)));
}
