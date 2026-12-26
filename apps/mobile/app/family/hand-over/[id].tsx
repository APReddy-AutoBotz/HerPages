import { offerTransfer } from "@herpages/vault-backup";
import { useLocalSearchParams } from "expo-router";
import { accountFor } from "@/account/account";
import { ReadCode } from "@/account/read-code";
import { copy } from "@/copy";
import { Screen, Txt } from "@/ui/kit";
import { withChild } from "@/vault/children";
import { useStore, useVault } from "@/vault/vault-provider";

/** On her guardian's phone, once she is 18: reads the code on hers and passes the key of her backup on. */
export default function HandOver() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { accountAllowed } = useVault();
  const { run } = useStore();
  if (!accountAllowed) return <Screen back title={copy.family.title}><Txt>{copy.family.notHere}</Txt></Screen>;
  return (
    <ReadCode words={copy.family.reading} onRead={(pairing) => run(async (own) => {
      const service = await accountFor(own).service();
      await withChild(id, (hers) => offerTransfer(hers.store, pairing, service));
    })} />
  );
}
