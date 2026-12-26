import { useLocalSearchParams } from "expo-router";
import { copy } from "@/copy";
import { Screen, Txt } from "@/ui/kit";
import { ChildNotebook, useVault } from "@/vault/vault-provider";
import EncryptedCopy from "../../encrypted-copy";

/** Her recovery words and an encrypted file of her Pages, made without opening them on the screens. */
export default function ChildCopy() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { accountAllowed } = useVault();
  if (!accountAllowed) return <Screen back title={copy.family.title}><Txt>{copy.family.notHere}</Txt></Screen>;
  return <ChildNotebook id={id}><EncryptedCopy /></ChildNotebook>;
}
