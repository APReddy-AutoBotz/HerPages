import type { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/theme";
import { Icon, type IconName } from "./icon";
import { Txt } from "./kit";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, IconName> = { index: "today", pages: "pages", discover: "discover", help: "help", you: "you" };
const SIMPLE = ["index", "pages", "help"];

export function TabBar({ state, descriptors, navigation }: TabBarProps) {
  const { colors, line, simpleNavigation, scale } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[bar.outer, { backgroundColor: colors.surface, borderColor: line, paddingBottom: bottom }]}>
      <View role="tablist" style={bar.inner}>
        {state.routes.map((route, index) => {
          const icon = ICONS[route.name];
          if (!icon || (simpleNavigation && !SIMPLE.includes(route.name))) return null;
          const selected = state.index === index;
          const label = descriptors[route.key]?.options.title ?? route.name;
          return (
            <Pressable
              key={route.key}
              role="tab"
              aria-selected={selected}
              aria-label={label}
              style={bar.tab}
              onPress={() => {
                const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!selected && !event.defaultPrevented) navigation.navigate(route.name);
              }}
            >
              <View style={[bar.marker, { backgroundColor: selected ? colors.action : "transparent" }]} />
              <Icon name={icon} color={selected ? colors.action : colors.mutedText} />
              {/* Five labels share one row, so growth is capped here and nowhere else. */}
              <Txt variant="small" tone={selected ? "action" : "mutedText"} numberOfLines={1} style={{ fontSize: 13 * Math.min(scale, 1.15), lineHeight: 18 * Math.min(scale, 1.15), fontWeight: selected ? "600" : "400" }}>{label}</Txt>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const bar = StyleSheet.create({
  outer: { borderTopWidth: 1 },
  inner: { flexDirection: "row", width: "100%", maxWidth: 640, alignSelf: "center" },
  tab: { flex: 1, minHeight: 60, alignItems: "center", justifyContent: "center", gap: 2, paddingBottom: 6 },
  marker: { width: 28, height: 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, marginBottom: 5 },
});
