import { Tabs } from "expo-router";
import { copy } from "@/copy";
import { useTheme } from "@/theme/theme";
import { TabBar } from "@/ui/tab-bar";

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}>
      <Tabs.Screen name="index" options={{ title: copy.tabs.today }} />
      <Tabs.Screen name="pages" options={{ title: copy.tabs.pages }} />
      <Tabs.Screen name="discover" options={{ title: copy.tabs.discover }} />
      <Tabs.Screen name="help" options={{ title: copy.tabs.help }} />
      <Tabs.Screen name="you" options={{ title: copy.tabs.you }} />
    </Tabs>
  );
}
