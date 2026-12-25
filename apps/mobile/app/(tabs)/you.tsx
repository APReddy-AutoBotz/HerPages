import { useRouter } from "expo-router";
import { canHaveAccount } from "@/account/settings";
import { copy } from "@/copy";
import { Button, Group, RowLink, Screen, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

export default function You() {
  const t = copy.you;
  const router = useRouter();
  const { profile, persona, age, lock, leaveSample } = useVault();
  const online = canHaveAccount(persona !== null, age);
  return (
    <Screen
      tab
      head={
        <>
          <Txt variant={profile.name ? "hersGreeting" : "display"}>{profile.name || t.title}</Txt>
          <Txt>{`${t.context}: ${persona ? persona.label : t.ownPages}`}</Txt>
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
        {online ? <RowLink icon="people" label={copy.online.link} onPress={() => router.push("/online")} /> : null}
        {online ? <RowLink icon="cloud" label={copy.account.link} onPress={() => router.push("/account")} /> : null}
      </Group>
      {persona ? <Button label={t.leaveSample} onPress={() => void leaveSample()} /> : <Button kind="secondary" icon="lock" label={t.lock} onPress={() => void lock()} />}
    </Screen>
  );
}
