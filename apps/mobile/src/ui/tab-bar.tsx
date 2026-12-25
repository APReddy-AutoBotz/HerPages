import type { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/theme";
import { Icon, type IconName } from "./icon";
import { Txt, useFocusRing } from "./kit";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, IconName> = { index: "today", pages: "pages", discover: "discover", help: "help", you: "you" };
const SIMPLE = ["index", "pages", "help"];

/** Index tabs along the bottom of the book. The open one is cut from the same cloth as the cover. */
export function TabBar({ state, descriptors, navigation }: TabBarProps) {
  const { colors, line, simpleNavigation } = useTheme();
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[bar.outer, { backgroundColor: colors.surface, borderColor: line, paddingBottom: bottom }]}>
      <View role="tablist" style={bar.inner}>
        {state.routes.map((route, index) => {
          const icon = ICONS[route.name];
          if (!icon || (simpleNavigation && !SIMPLE.includes(route.name))) return null;
          const selected = state.index === index;
          return (
            <IndexTab
              key={route.key}
              icon={icon}
              selected={selected}
              label={descriptors[route.key]?.options.title ?? route.name}
              onPress={() => {
                const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (!selected && !event.defaultPrevented) navigation.navigate(route.name);
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

function IndexTab({ icon, label, selected, onPress }: { icon: IconName; label: string; selected: boolean; onPress: () => void }) {
  const { colors, cover, scale } = useTheme();
  const { ring, handlers } = useFocusRing();
  // Five labels share one row, so growth is capped here and nowhere else.
  const grow = Math.min(scale, 1.15);
  return (
    <Pressable role="tab" aria-selected={selected} aria-label={label} onPress={onPress} {...handlers} style={[bar.tab, selected && { backgroundColor: cover.fill }, ring]}>
      <Icon name={icon} color={selected ? cover.ink : colors.mutedText} />
      <Txt variant={selected ? "tab" : "small"} tone={selected ? "onCover" : "mutedText"} numberOfLines={1} style={{ fontSize: (selected ? 14 : 13) * grow, lineHeight: 17 * grow }}>{label}</Txt>
    </Pressable>
  );
}

const bar = StyleSheet.create({
  outer: { borderTopWidth: 1 },
  inner: { flexDirection: "row", width: "100%", maxWidth: 640, alignSelf: "center", paddingHorizontal: 4, paddingBottom: 6 },
  tab: { flex: 1, minHeight: 58, alignItems: "center", justifyContent: "center", gap: 3, borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
});
