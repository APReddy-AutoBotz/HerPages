import { useRouter } from "expo-router";
import { copy } from "@/copy";
import { Button, Group, RowLink, Screen, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

export default function You() {
  const t = copy.you;
  const router = useRouter();
  const { profile, persona, child, lock, opensForAnyone, leaveSample, accountAllowed } = useVault();
  return (
    <Screen
      tab
      head={
        <>
          <Txt variant={profile.name ? "hersGreeting" : "display"}>{profile.name || t.title}</Txt>
          <Txt>{`${t.context}: ${persona ? persona.label : child ? copy.family.context : t.ownPages}`}</Txt>
        </>
      }
    >
      <Group title={t.groups.story}>
        <RowLink icon="plant" label={t.plant} onPress={() => router.push("/plant")} />
        <RowLink icon="goal" label={t.goals} onPress={() => router.push("/goals")} />
        <RowLink icon="clock" label={t.routines} onPress={() => router.push("/routines")} />
        <RowLink icon="heart" label={t.interests} onPress={() => router.push("/interests")} />
        <RowLink icon="you" label={t.profile} onPress={() => router.push("/profile")} />
      </Group>
      <Group title={t.groups.app}>
        <RowLink icon="letters" label={t.appearance} onPress={() => router.push("/appearance")} />
        <RowLink icon="shield" label={t.privacy} onPress={() => router.push("/privacy")} />
        {accountAllowed ? <RowLink icon="people" label={copy.online.link} onPress={() => router.push("/online")} /> : null}
        {accountAllowed ? <RowLink icon="cloud" label={copy.account.link} onPress={() => router.push("/account")} /> : null}
        {accountAllowed ? <RowLink icon="heart" label={copy.family.link} onPress={() => router.push("/family")} /> : null}
      </Group>
      {persona ? <Button label={t.leaveSample} onPress={() => void leaveSample()} /> : <Button kind="secondary" icon={opensForAnyone ? undefined : "lock"} label={child ? copy.family.close : opensForAnyone ? t.close : t.lock} onPress={() => void lock()} />}
    </Screen>
  );
}
