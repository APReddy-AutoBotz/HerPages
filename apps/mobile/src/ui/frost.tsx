import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { seeThrough } from "@/theme/theme";

/** What lies under glass that floats over the page. A browser needs no help to find it. */
export const FrostSource = ({ children }: { children: ReactNode }) => <View style={{ flex: 1 }}>{children}</View>;

interface PaneProps {
  /** The colour of the glass. */
  color: string;
  /** How much of that colour is there. Never so little that the words on the glass get hard to read. */
  part: number;
  /** Whether the glass itself is dark or light, for the phone's own frosting. */
  tone: "dark" | "light";
  /** The glass lies in the page and moves with it. */
  inFlow?: boolean;
}

/** Glass: what lies behind it shows through softened, under a wash of its own colour. It fills the shape it is put in. */
export function Pane({ color, part }: PaneProps) {
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: seeThrough(color, part) }, { backdropFilter: "blur(22px) saturate(1.5)" } as object]} />;
}
