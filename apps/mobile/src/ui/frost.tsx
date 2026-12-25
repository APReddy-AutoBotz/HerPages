import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";

export const seeThrough = (hex: string, part: number) => `${hex}${Math.round(part * 255).toString(16).padStart(2, "0")}`;

/** What lies under the frosted bar. A browser needs no help to find it. */
export const FrostSource = ({ children }: { children: ReactNode }) => <View style={{ flex: 1 }}>{children}</View>;

/** Frosted glass over a page. It lets colour through but never enough to disturb the words on it. */
export function Frost() {
  const { colors } = useTheme();
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: seeThrough(colors.surface, 0.86) }, { backdropFilter: "blur(22px) saturate(1.6)" } as object]} />;
}
