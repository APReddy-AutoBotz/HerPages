import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { canHaveAccount } from "@/account/settings";
import { copy } from "@/copy";
import { ConfirmDelete } from "@/ui/confirm-delete";
import { Button, Group, Loading, RowLink, Screen, Txt } from "@/ui/kit";
import { useVault, useVaultData } from "@/vault/vault-provider";

export default function Privacy() {
  const t = copy.privacy;
  const router = useRouter();
  const { storageKind, destroy, persona, leaveSample, age } = useVault();
  const count = useVaultData((store) => store.countPages(), "count");
  const [asking, setAsking] = useState(false);
  if (count === undefined) return <Screen back title={t.title}><Loading /></Screen>;
  const account = canHaveAccount(persona !== null, age);
  const facts = [
    [t.where, storageKind === "encrypted_device" ? t.device(count) : t.demo(count)],
    [t.backup, account ? t.backupChoice : t.backupOff],
    [t.sharing, account ? t.sharingChoice : t.sharingOff],
    [t.ai, account ? t.aiChoice : t.aiOff],
    [t.analytics, t.analyticsOff],
  ] as const;
  return (
    <Screen back title={t.title}>
      {facts.map(([title, body]) => (
        <View key={title} style={{ gap: 4 }}>
          <Txt variant="heading">{title}</Txt>
          <Txt>{body}</Txt>
        </View>
      ))}
      <Group>
        {account ? <RowLink icon="cloud" label={copy.account.link} detail={copy.account.linkHint} onPress={() => router.push("/account")} /> : null}
        {account ? <RowLink icon="check" label={copy.online.agreements.link} detail={copy.online.agreements.linkHint} onPress={() => router.push("/online/agreements")} /> : null}
        <RowLink icon="key" label={t.copies} detail={t.copiesHint} onPress={() => router.push("/encrypted-copy")} />
      </Group>
      <Button kind="danger" label={t.deleteAll} onPress={() => setAsking(true)} style={{ marginTop: 12 }} />
      <ConfirmDelete open={asking} title={t.deleteTitle} body={t.deleteBody} onClose={() => setAsking(false)} onConfirm={persona ? leaveSample : destroy} />
    </Screen>
  );
}
