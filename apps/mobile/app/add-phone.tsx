import { approvePhone } from "@herpages/vault-backup";
import { accountFor } from "@/account/account";
import { ReadCode } from "@/account/read-code";
import { copy } from "@/copy";
import { Screen, Txt } from "@/ui/kit";
import { useStore, useVault } from "@/vault/vault-provider";

/** On a phone that is already trusted: reads the code on the new one and passes the key on. */
export default function AddPhone() {
  const { accountAllowed } = useVault();
  const { run } = useStore();
  if (!accountAllowed) return <Screen back title={copy.addPhone.title}><Txt>{copy.privacy.backupOff}</Txt></Screen>;
  return <ReadCode words={copy.addPhone} onRead={(pairing) => run(async (store) => approvePhone(store, pairing, await accountFor(store).service()))} />;
}
