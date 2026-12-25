import { useRouter } from "expo-router";
import { View } from "react-native";
import { canHaveAccount } from "@/account/settings";
import { copy } from "@/copy";
import { Button, RowLink, Screen, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

export default function You() {
  const t = copy.you;
  const router = useRouter();
  const { profile, persona, age, lock, leaveSample } = useVault();
  return (
    <Screen
      tab
      marble={{ space: 120 }}
      cover={
        <>
          <Txt variant={profile.name ? "hersGreeting" : "display"} tone="onCover">{profile.name || t.title}</Txt>
          <Txt tone="onCover">{`${t.context}: ${persona ? persona.label : t.ownPages}`}</Txt>
        </>
      }
    >
      <View>
        <Txt variant="heading">{t.groups.story}</Txt>
        <RowLink icon="goal" label={t.goals} onPress={() => router.push("/goals")} />
        <RowLink icon="clock" label={t.routines} onPress={() => router.push("/routines")} />
        <RowLink icon="heart" label={t.interests} onPress={() => router.push("/interests")} />
        <RowLink icon="you" label={t.profile} onPress={() => router.push("/profile")} />
      </View>
      <View style={{ marginTop: 8 }}>
        <Txt variant="heading">{t.groups.app}</Txt>
        <RowLink icon="letters" label={t.appearance} onPress={() => router.push("/appearance")} />
        <RowLink icon="shield" label={t.privacy} onPress={() => router.push("/privacy")} />
        {canHaveAccount(persona !== null, age) ? (
          <>
            <RowLink icon="people" label={copy.online.link} onPress={() => router.push("/online")} />
            <RowLink icon="cloud" label={copy.account.link} onPress={() => router.push("/account")} />
          </>
        ) : null}
      </View>
      {persona ? <Button label={t.leaveSample} onPress={() => void leaveSample()} /> : <Button kind="secondary" icon="lock" label={t.lock} onPress={() => void lock()} />}
    </Screen>
  );
}
