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
    <Screen tab title={profile.name || t.title}>
      <Txt tone="mutedText">{`${t.context}: ${persona ? persona.label : t.ownPages}`}</Txt>
      <View>
        <RowLink label={t.goals} onPress={() => router.push("/goals")} />
        <RowLink label={t.routines} onPress={() => router.push("/routines")} />
        <RowLink label={t.interests} onPress={() => router.push("/interests")} />
        <RowLink label={t.profile} onPress={() => router.push("/profile")} />
        <RowLink label={t.appearance} onPress={() => router.push("/appearance")} />
        <RowLink label={t.privacy} onPress={() => router.push("/privacy")} />
        {canHaveAccount(persona !== null, age) ? (
          <>
            <RowLink label={copy.online.link} onPress={() => router.push("/online")} />
            <RowLink label={copy.account.link} onPress={() => router.push("/account")} />
          </>
        ) : null}
      </View>
      {persona ? <Button label={t.leaveSample} onPress={() => void leaveSample()} /> : <Button kind="secondary" icon="lock" label={t.lock} onPress={() => void lock()} />}
    </Screen>
  );
}
