import { roomOf } from "@herpages/design-tokens";
import { Stack } from "expo-router";
import { useColorScheme, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { DailyBackup } from "@/account/daily-backup";
import { copy } from "@/copy";
import { ReminderSync } from "@/features/reminder-sync";
import { useLettering } from "@/theme/fonts";
import { useTheme } from "@/theme/theme";
import { Cover } from "@/ui/cover";
import { Loading } from "@/ui/kit";
import { useVault, VaultProvider } from "@/vault/vault-provider";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <VaultProvider>
        <ReminderSync />
        <DailyBackup />
        <Navigator />
      </VaultProvider>
    </SafeAreaProvider>
  );
}

/** Private screens exist only while a vault is open, so a deep link can never reach one. */
function Navigator() {
  const { status } = useVault();
  const { colors, language, reduceMotion } = useTheme();
  const lettering = useLettering(language);
  const night = useColorScheme() === "dark";
  if (status === "loading" || !lettering) {
    return <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.background }}><Loading /></View>;
  }
  // Her screens are taken away whole before her notebook closes, so that none of them is drawn while it does. What
  // stands there for that moment is the bare wall of the room in which the closed notebook is shown next.
  if (status === "closing") return <View style={{ flex: 1, backgroundColor: roomOf(null, night).wall }} />;
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, animation: reduceMotion ? "none" : "default", contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Protected guard={status === "open"}>
          <Stack.Screen name="(tabs)" options={{ title: "HerPages" }} />
          <Stack.Screen name="page/new" options={{ title: copy.editor.newTitle }} />
          <Stack.Screen name="page/[id]" options={{ title: copy.pages.title }} />
          <Stack.Screen name="page/edit/[id]" options={{ title: copy.editor.editTitle }} />
          <Stack.Screen name="plant" options={{ title: copy.plant.title }} />
          <Stack.Screen name="goals/index" options={{ title: copy.goals.title }} />
          <Stack.Screen name="goals/new" options={{ title: copy.goals.add }} />
          <Stack.Screen name="goals/[id]" options={{ title: copy.goals.title }} />
          <Stack.Screen name="routines" options={{ title: copy.routines.title }} />
          <Stack.Screen name="interests" options={{ title: copy.interests.title }} />
          <Stack.Screen name="activity/[id]" options={{ title: copy.discover.activities }} />
          <Stack.Screen name="opportunity/[id]" options={{ title: copy.discover.opportunities }} />
          <Stack.Screen name="profile" options={{ title: copy.profile.title }} />
          <Stack.Screen name="appearance" options={{ title: copy.appearance.title }} />
          <Stack.Screen name="privacy" options={{ title: copy.privacy.title }} />
          <Stack.Screen name="encrypted-copy" options={{ title: copy.copies.title }} />
          <Stack.Screen name="account" options={{ title: copy.account.title }} />
          <Stack.Screen name="add-phone" options={{ title: copy.addPhone.title }} />
          <Stack.Screen name="family/index" options={{ title: copy.family.title }} />
          <Stack.Screen name="family/[id]" options={{ title: copy.family.title }} />
          <Stack.Screen name="family/copy/[id]" options={{ title: copy.copies.title }} />
          <Stack.Screen name="family/hand-over/[id]" options={{ title: copy.family.reading.title }} />
          <Stack.Screen name="online/index" options={{ title: copy.online.title }} />
          <Stack.Screen name="online/programs" options={{ title: copy.online.programs.title }} />
          <Stack.Screen name="online/program/[id]" options={{ title: copy.online.programs.title }} />
          <Stack.Screen name="online/helper" options={{ title: copy.online.helper.title }} />
          <Stack.Screen name="online/check-ins" options={{ title: copy.online.checkIns.title }} />
          <Stack.Screen name="online/circles" options={{ title: copy.online.circles.title }} />
          <Stack.Screen name="online/circle/[id]" options={{ title: copy.online.circles.title }} />
          <Stack.Screen name="online/helpers" options={{ title: copy.online.helpers.title }} />
          <Stack.Screen name="online/plan" options={{ title: copy.online.plan.title }} />
          <Stack.Screen name="online/agreements" options={{ title: copy.online.agreements.title }} />
          <Stack.Screen name="online/circle-safety" options={{ title: copy.online.circles.safety }} />
          <Stack.Screen name="online/mentoring/index" options={{ title: copy.online.mentoring.title }} />
          <Stack.Screen name="online/mentoring/[id]" options={{ title: copy.online.mentoring.title }} />
        </Stack.Protected>
        <Stack.Protected guard={status === "new"}>
          <Stack.Screen name="welcome" options={{ title: "HerPages" }} />
          <Stack.Screen name="setup" options={{ title: copy.setup.aboutTitle }} />
          <Stack.Screen name="open-copy" options={{ title: copy.openCopy.title }} />
          <Stack.Screen name="open-backup" options={{ title: copy.openBackup.title }} />
        </Stack.Protected>
        <Stack.Protected guard={status === "locked"}>
          <Stack.Screen name="unlock" options={{ title: copy.unlock.title }} />
        </Stack.Protected>
        <Stack.Protected guard={status === "blocked"}>
          <Stack.Screen name="blocked" options={{ title: copy.blocked.title }} />
        </Stack.Protected>
        <Stack.Protected guard={status !== "open"}>
          <Stack.Screen name="sample" options={{ title: copy.sample.title }} />
          <Stack.Screen name="guardian" options={{ title: copy.guardian.title }} />
          <Stack.Screen name="help-now" options={{ title: copy.help.title }} />
        </Stack.Protected>
      </Stack>
      <Cover />
    </View>
  );
}
