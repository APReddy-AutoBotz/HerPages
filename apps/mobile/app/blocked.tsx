import { useRouter } from "expo-router";
import { useState } from "react";
import { copy } from "@/copy";
import { ConfirmDelete } from "@/ui/confirm-delete";
import { Button, Group, RowLink, Screen, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

export default function Blocked() {
  const router = useRouter();
  const { blocked, destroy } = useVault();
  const [asking, setAsking] = useState(false);
  return (
    <Screen title={copy.blocked.title}>
      <Txt>{copy.blocked[blocked ?? "failed"]}</Txt>
      <Group><RowLink icon="phone" label={copy.welcome.help} onPress={() => router.push("/help-now")} /></Group>
      {blocked === "newer" ? null : <Button kind="danger" label={copy.blocked.startOver} onPress={() => setAsking(true)} />}
      <ConfirmDelete open={asking} title={copy.blocked.startOver} body={copy.blocked.startOverConfirm} onClose={() => setAsking(false)} onConfirm={destroy} />
    </Screen>
  );
}
