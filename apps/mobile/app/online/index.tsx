import { useRouter } from "expo-router";
import { View } from "react-native";
import { canHaveAccount } from "@/account/settings";
import { copy } from "@/copy";
import { RowLink, Screen, Txt } from "@/ui/kit";
import { useVault } from "@/vault/vault-provider";

const t = copy.online;

export default function Online() {
  const router = useRouter();
  const { persona, age } = useVault();
  if (!canHaveAccount(persona !== null, age)) return <Screen back title={t.title}><Txt>{t.notHere}</Txt></Screen>;
  return (
    <Screen back title={t.title}>
      <Txt>{t.intro}</Txt>
      <View>
        <RowLink label={t.programs.link} detail={t.programs.linkHint} onPress={() => router.push("/online/programs")} />
        <RowLink label={t.circles.link} detail={t.circles.linkHint} onPress={() => router.push("/online/circles")} />
        <RowLink label={t.mentoring.link} detail={t.mentoring.linkHint} onPress={() => router.push("/online/mentoring")} />
        <RowLink label={t.checkIns.link} detail={t.checkIns.linkHint} onPress={() => router.push("/online/check-ins")} />
        <RowLink label={t.helper.link} detail={t.helper.linkHint} onPress={() => router.push("/online/helper")} />
      </View>
    </Screen>
  );
}
