import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { DailyBackup } from "@/account/daily-backup";
import { copy } from "@/copy";
import { ReminderSync } from "@/features/reminder-sync";
import { useTheme } from "@/theme/theme";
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
  const { colors, dark, reduceMotion } = useTheme();
  if (status === "loading") {
    return <View style={{ flex: 1, justifyContent: "center", backgroundColor: colors.background }}><Loading /></View>;
  }
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, animation: reduceMotion ? "none" : "default", contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Protected guard={status === "open"}>
          <Stack.Screen name="(tabs)" options={{ title: "HerPages" }} />
          <Stack.Screen name="page/new" options={{ title: copy.editor.newTitle }} />
          <Stack.Screen name="page/[id]" options={{ title: copy.pages.title }} />
          <Stack.Screen name="page/edit/[id]" options={{ title: copy.editor.editTitle }} />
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
    </>
  );
}
