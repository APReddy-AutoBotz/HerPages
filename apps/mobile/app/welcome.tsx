import { useRouter } from "expo-router";
import { useWindowDimensions, View } from "react-native";
import { brand } from "@herpages/design-tokens";
import { serviceSettings } from "@/account/settings";
import { copy, offered } from "@/copy";
import { useVault } from "@/vault/vault-provider";
import { Button, Card, Group, PillLink, RowLink, Screen, Txt } from "@/ui/kit";
import { FirstPlant, useFirstStanding } from "@/ui/plant";

export default function Welcome() {
  const router = useRouter();
  const t = copy.welcome;
  const { preferences, setPreferences } = useVault();
  const other = offered().find((id) => id !== preferences.language);
  const { width, height } = useWindowDimensions();
  const room = { width: Math.min(340, width - 40), height: Math.round(Math.max(210, Math.min(360, height * 0.38))) };
  return (
    <Screen
      head={
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <Txt variant="heading" plain>{brand.name}</Txt>
          <PillLink icon="phone" label={t.help} onPress={() => router.push("/help-now")} />
        </View>
      }
      plant={<FirstPlant {...room} />}
      stand={useFirstStanding(room.width, room.height)}
    >
      <Card>
        <Txt variant="hersTitle">{t.title}</Txt>
        <Txt>{t.intro}</Txt>
        <Button label={t.start} onPress={() => router.push("/setup")} style={{ marginTop: 4 }} />
        <Txt variant="small" tone="mutedText" style={{ textAlign: "center" }}>{t.startHint}</Txt>
      </Card>
      <Group>
        {other ? <RowLink icon="letters" label={other === "te" ? "తెలుగులో చూడండి" : "English"} detail={other === "te" ? "Telugu. A draft that no person has checked yet." : copy.language.draft} onPress={() => void setPreferences({ language: other })} /> : null}
        <RowLink icon="eye" label={t.sample} detail={t.sampleHint} onPress={() => router.push("/sample")} />
        <RowLink icon="people" label={t.guardian} detail={t.guardianHint} onPress={() => router.push("/guardian")} />
        <RowLink icon="key" label={copy.openCopy.link} detail={copy.openCopy.linkHint} onPress={() => router.push("/open-copy")} />
        {serviceSettings ? <RowLink icon="cloud" label={copy.openBackup.link} detail={copy.openBackup.linkHint} onPress={() => router.push("/open-backup")} /> : null}
      </Group>
    </Screen>
  );
}
