import { useRouter } from "expo-router";
import { View } from "react-native";
import { brand } from "@herpages/design-tokens";
import { serviceSettings } from "@/account/settings";
import { copy } from "@/copy";
import { Button, RowLink, Screen, Txt } from "@/ui/kit";
import { RuledSheet } from "@/ui/page-sheet";

export default function Welcome() {
  const router = useRouter();
  const t = copy.welcome;
  return (
    <Screen>
      <Txt variant="strong" tone="mutedText">{brand.name}</Txt>
      <RuledSheet lines={1}>
        <Txt variant="display" style={{ paddingRight: 48 }}>{t.title}</Txt>
        <Txt>{t.intro}</Txt>
      </RuledSheet>
      <View style={{ gap: 8, marginTop: 16 }}>
        <Button label={t.start} onPress={() => router.push("/setup")} />
        <Txt variant="small" tone="mutedText" style={{ textAlign: "center" }}>{t.startHint}</Txt>
      </View>
      <View>
        <RowLink label={t.guardian} detail={t.guardianHint} onPress={() => router.push("/guardian")} />
        <RowLink label={copy.openCopy.link} detail={copy.openCopy.linkHint} onPress={() => router.push("/open-copy")} />
        {serviceSettings ? <RowLink label={copy.openBackup.link} detail={copy.openBackup.linkHint} onPress={() => router.push("/open-backup")} /> : null}
        <RowLink label={t.sample} detail={t.sampleHint} onPress={() => router.push("/sample")} />
        <RowLink icon="phone" label={t.help} onPress={() => router.push("/help-now")} />
      </View>
    </Screen>
  );
}
