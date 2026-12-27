import type { Tabs } from "expo-router";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { room } from "@herpages/design-tokens";
import { useTheme } from "@/theme/theme";
import { Pane } from "./frost";
import { Icon, type IconName } from "./icon";
import { Txt, useFocusRing } from "./kit";

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const ICONS: Record<string, IconName> = { index: "today", pages: "pages", discover: "discover", help: "help", you: "you" };
const SIMPLE = ["index", "pages", "help"];

/** A bar of pale glass that floats over the page and over her room. The mark of the open tab runs along it. */
export function TabBar({ state, descriptors, navigation }: TabBarProps) {
  const { colors, line, barGlass, dark, simpleNavigation } = useTheme();
  const { bottom } = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const tabs = state.routes.flatMap((route, index) => (ICONS[route.name] && (!simpleNavigation || SIMPLE.includes(route.name)) ? [{ route, index, icon: ICONS[route.name]! }] : []));
  return (
    <View pointerEvents="box-none" style={[bar.outer, { bottom: bottom + 10 }]}>
      <View testID="tab-bar" style={[bar.float, { borderColor: line }]}>
        <View style={bar.glass}><Pane color={barGlass} part={room.barGlass} tone={dark ? "dark" : "light"} /></View>
        <View role="tablist" onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} style={bar.inner}>
          <Drop at={tabs.findIndex(({ index }) => index === state.index)} size={width / tabs.length} color={colors.action} />
          {tabs.map(({ route, index, icon }) => (
            <IndexTab
              key={route.key}
              icon={icon}
              selected={state.index === index}
              label={descriptors[route.key]?.options.title ?? route.name}
              onPress={() => {
                const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
                if (state.index !== index && !event.defaultPrevented) navigation.navigate(route.name);
              }}
            />
          ))}
        </View>
        {/* Light on the upper edge of the glass. */}
        <View pointerEvents="none" style={[bar.shine, { borderColor: colors.surface }]} />
      </View>
    </View>
  );
}

/** Its front edge leaves first and its back edge follows, so it stretches on the way. */
function Drop({ at, size, color }: { at: number; size: number; color: string }) {
  const { reduceMotion } = useTheme();
  const [left] = useState(() => new Animated.Value(at));
  const [right] = useState(() => new Animated.Value(at));
  const last = useRef(at);
  useEffect(() => {
    const forward = at > last.current;
    last.current = at;
    if (reduceMotion) {
      left.setValue(at);
      right.setValue(at);
      return;
    }
    const go = (value: Animated.Value, first: boolean) => Animated.spring(value, { toValue: at, stiffness: first ? 420 : 210, damping: first ? 34 : 24, mass: 1, useNativeDriver: false });
    const motion = Animated.parallel([go(right, forward), go(left, !forward)]);
    motion.start();
    return () => motion.stop();
  }, [at, left, right, reduceMotion]);
  if (at < 0 || !size) return null;
  return <Animated.View aria-hidden style={[bar.drop, { backgroundColor: color, left: Animated.multiply(left, size), width: Animated.add(Animated.multiply(Animated.subtract(right, left), size), size) }]} />;
}

function IndexTab({ icon, label, selected, onPress }: { icon: IconName; label: string; selected: boolean; onPress: () => void }) {
  const { colors, scale, language } = useTheme();
  const { ring, handlers } = useFocusRing();
  // Five labels share one row, so growth is capped here and nowhere else.
  const grow = Math.min(scale, 1.15);
  return (
    <Pressable role="tab" aria-selected={selected} aria-label={label} onPress={onPress} {...handlers} style={[bar.tab, ring]}>
      <Icon name={icon} color={selected ? colors.onAction : colors.text} />
      <Txt variant="tab" tone={selected ? "onAction" : "text"} numberOfLines={1} style={{ fontSize: 13.5 * grow, lineHeight: (language === "te" ? 21 : 17) * grow }}>{label}</Txt>
    </Pressable>
  );
}

const bar = StyleSheet.create({
  outer: { position: "absolute", left: 8, right: 8, alignItems: "center" },
  float: { width: "100%", maxWidth: 520, borderRadius: 34, borderWidth: 1, padding: 4, boxShadow: "0 2px 6px rgba(0,0,0,0.14), 0 16px 36px -10px rgba(0,0,0,0.5)" },
  glass: { ...StyleSheet.absoluteFill, borderRadius: 33, overflow: "hidden" },
  shine: { ...StyleSheet.absoluteFill, borderRadius: 33, borderTopWidth: 1, opacity: 0.7 },
  inner: { flexDirection: "row" },
  drop: { position: "absolute", top: 0, bottom: 0, borderRadius: 26 },
  tab: { flex: 1, minHeight: 58, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 28 },
});
