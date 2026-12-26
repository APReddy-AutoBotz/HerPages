import { BlurTargetView, BlurView } from "expo-blur";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { seeThrough } from "@/theme/theme";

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

/** Older phones would have to blur on the processor, so before Android 12 glass is a nearly solid sheet. */
const CAN_BLUR = Platform.OS === "ios" || (Platform.OS === "android" && Platform.Version >= 31);

interface PaneProps {
  color: string;
  part: number;
  tone: "dark" | "light";
  inFlow?: boolean;
}

/** Glass: what lies behind it shows through softened, under a wash of its own colour. It fills the shape it is put in. */
export function Pane({ color, part, tone, inFlow }: PaneProps) {
  const target = useSyncExternalStore(listen, () => source);
  // On Android glass cannot blur the page it is itself a part of. There it is tinted glass, a little more solid.
  const blurs = Platform.OS === "ios" || (CAN_BLUR && !inFlow && target !== null);
  const wash = blurs ? part : inFlow ? Math.max(part, 0.8) : 0.97;
  return (
    <>
      {blurs ? <BlurView {...(Platform.OS === "android" && target ? { blurTarget: target, blurMethod: "dimezisBlurViewSdk31Plus" as const } : {})} intensity={60} tint={tone} style={StyleSheet.absoluteFill} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: seeThrough(color, wash) }]} />
    </>
  );
}
