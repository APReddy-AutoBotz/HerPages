import { useEffect } from "react";
import { childIsHere, listChildren, mayOpen, withChild } from "@/vault/children";
import { useStore, useVault } from "@/vault/vault-provider";
import { accountFor, backupIsDue, saveBackup } from "./account";

/** Once each time the notebook is opened. A problem is shown under Account and backup, not here. */
export function DailyBackup() {
  const { accountAllowed } = useVault();
  const { store, photoFiles, run } = useStore();
  useEffect(() => {
    if (!store || !photoFiles || !accountAllowed) return;
    void (async () => {
      if (await backupIsDue(store)) await run(() => saveBackup(store, photoFiles)).catch(() => undefined);
      const account = accountFor(store);
      for (const child of (await listChildren(store)).filter(mayOpen)) {
        if (!(await childIsHere(child.id))) continue;
        await withChild(child.id, async (hers) => (await backupIsDue(hers.store, account)) && run(() => saveBackup(hers.store, hers.photoFiles, { account }))).catch(() => undefined);
      }
    })().catch(() => undefined);
  }, [store, photoFiles, accountAllowed, run]);
  return null;
}
