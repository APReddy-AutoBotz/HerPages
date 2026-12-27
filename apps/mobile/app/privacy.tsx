import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { copy } from "@/copy";
import { ConfirmDelete } from "@/ui/confirm-delete";
import { Button, Group, Loading, RowLink, Screen, Txt } from "@/ui/kit";
import { useVault, useVaultData } from "@/vault/vault-provider";

export default function Privacy() {
  const t = copy.privacy;
  const router = useRouter();
  const { storageKind, opensForAnyone, destroy, persona, child, leaveSample, accountAllowed } = useVault();
  const count = useVaultData((store) => store.countPages(), "count");
  const [asking, setAsking] = useState(false);
  if (count === undefined) return <Screen back title={t.title}><Loading /></Screen>;
  const facts = [
    [t.where, storageKind === "encrypted_device" ? t.device(count) : t.demo(count)],
    // Only where Pages are kept: the browser demo and the samples have nothing that a lock would guard.
    ...(storageKind === "encrypted_device" ? [[t.opens, opensForAnyone ? t.opensForAnyone : t.opensWithPhoneLock] as const] : []),
    ...(child ? [[copy.family.whoReads, copy.family.whoReadsBody] as const] : []),
    [t.backup, child ? copy.family.backupHere : accountAllowed ? t.backupChoice : t.backupOff],
    [t.sharing, child ? copy.family.noSharing : accountAllowed ? t.sharingChoice : t.sharingOff],
    [t.ai, accountAllowed ? t.aiChoice : t.aiOff],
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
        {accountAllowed ? <RowLink icon="cloud" label={copy.account.link} detail={copy.account.linkHint} onPress={() => router.push("/account")} /> : null}
        {accountAllowed ? <RowLink icon="check" label={copy.online.agreements.link} detail={copy.online.agreements.linkHint} onPress={() => router.push("/online/agreements")} /> : null}
        <RowLink icon="key" label={t.copies} detail={t.copiesHint} onPress={() => router.push("/encrypted-copy")} />
        <RowLink icon="info" label={copy.licenses.title} detail={copy.licenses.hint} onPress={() => router.push("/licenses")} />
      </Group>
      <Button kind="danger" label={t.deleteAll} onPress={() => setAsking(true)} style={{ marginTop: 12 }} />
      <ConfirmDelete open={asking} title={child ? copy.family.deleteTitle : t.deleteTitle} body={child ? copy.family.deleteBody : t.deleteBody} onClose={() => setAsking(false)} onConfirm={persona ? leaveSample : destroy} />
    </Screen>
  );
}
