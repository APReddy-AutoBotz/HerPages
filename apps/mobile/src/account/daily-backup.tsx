import { useEffect } from "react";
import { useStore, useVault } from "@/vault/vault-provider";
import { backupIsDue, saveBackup } from "./account";
import { canHaveAccount } from "./settings";

/** Once each time the notebook is opened. A problem is shown under Account and backup, not here. */
export function DailyBackup() {
  const { persona, age } = useVault();
  const { store, photoFiles, run } = useStore();
  const allowed = canHaveAccount(persona !== null, age);
  useEffect(() => {
    if (!store || !photoFiles || !allowed) return;
    backupIsDue(store).then((due) => (due ? run(() => saveBackup(store, photoFiles)) : undefined)).catch(() => undefined);
  }, [store, photoFiles, allowed, run]);
  return null;
}
