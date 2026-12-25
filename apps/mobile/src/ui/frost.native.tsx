import { BlurTargetView, BlurView } from "expo-blur";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";

export const seeThrough = (hex: string, part: number) => `${hex}${Math.round(part * 255).toString(16).padStart(2, "0")}`;

/** Android has to be told which view to blur: the page of whichever tab is open. */
let source: RefObject<View | null> | null = null;
const listeners = new Set<() => void>();
const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function FrostSource({ children }: { children: ReactNode }) {
  const ref = useRef<View>(null);
  useFocusEffect(useCallback(() => {
    source = ref;
    listeners.forEach((listener) => listener());
  }, []));
  return <BlurTargetView ref={ref} style={{ flex: 1 }}>{children}</BlurTargetView>;
}

/** Older phones would have to blur on the processor, so before Android 12 this is a nearly solid sheet. */
const CAN_BLUR = Platform.OS === "ios" || (Platform.OS === "android" && Platform.Version >= 31);

export function Frost() {
  const { colors, dark } = useTheme();
  const target = useSyncExternalStore(listen, () => source);
  return (
    <>
      {CAN_BLUR && target ? <BlurView blurTarget={target} blurMethod="dimezisBlurViewSdk31Plus" intensity={60} tint={dark ? "dark" : "light"} style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: seeThrough(colors.surface, CAN_BLUR ? 0.86 : 0.97) }]} />
    </>
  );
}
