import { useRouter } from "expo-router";
import { View } from "react-native";
import { brand } from "@herpages/design-tokens";
import { serviceSettings } from "@/account/settings";
import { copy } from "@/copy";
import { Button, CoverLink, RowLink, Screen, Txt } from "@/ui/kit";
import { LifeEdges } from "@/ui/book";

export default function Welcome() {
  const router = useRouter();
  const t = copy.welcome;
  return (
    <Screen
      cover={
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: 16 }}>
            <Txt variant="heading" plain tone="onCover">{brand.name}</Txt>
            <CoverLink icon="phone" label={t.help} onPress={() => router.push("/help-now")} />
          </View>
          <Txt variant="hersGreeting" tone="onCover" style={{ marginTop: 18, maxWidth: 300 }}>{t.title}</Txt>
          <Txt tone="onCover">{t.intro}</Txt>
          <Button onCover label={t.start} onPress={() => router.push("/setup")} style={{ marginTop: 14 }} />
          <Txt variant="small" tone="onCover">{t.startHint}</Txt>
        </View>
      }
      underCover={<LifeEdges />}
    >
      <View>
        <RowLink label={t.guardian} detail={t.guardianHint} onPress={() => router.push("/guardian")} />
        <RowLink label={copy.openCopy.link} detail={copy.openCopy.linkHint} onPress={() => router.push("/open-copy")} />
        {serviceSettings ? <RowLink label={copy.openBackup.link} detail={copy.openBackup.linkHint} onPress={() => router.push("/open-backup")} /> : null}
        <RowLink label={t.sample} detail={t.sampleHint} onPress={() => router.push("/sample")} />
      </View>
    </Screen>
  );
}
