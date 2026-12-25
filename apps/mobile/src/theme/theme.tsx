import type { LifecycleStageId } from "@herpages/contracts";
import { covers, semantic, stages } from "@herpages/design-tokens";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo, useColorScheme } from "react-native";

export type ChapterId = LifecycleStageId;
export type TextSize = "normal" | "large" | "larger";

export interface Preferences {
  chapter: ChapterId | null;
  mode: "system" | "light" | "dark";
  textSize: TextSize;
  simpleNavigation: boolean;
  reduceMotion: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = { chapter: null, mode: "system", textSize: "normal", simpleNavigation: false, reduceMotion: false };

type SemanticColors = { [K in keyof typeof semantic.light]: string };
const PLAIN = { accent1: "#806BF2", accent2: "#B9AEEF", warm: "#FF7F86", surface: "#FAF8FC" };

export interface Theme {
  colors: SemanticColors;
  chapterId: ChapterId | null;
  /** Decoration only. Never use these behind text or as the sole meaning of a control. */
  chapter: { accent1: string; accent2: string; warm: string };
  /** The front of her book. Only `ink` may be written on `fill`; `mark` is for ribbons and milestones. */
  cover: { fill: string; ink: string; mark: string };
  /** Quiet card edges and paper rules. Decoration, so it carries no contrast duty. */
  line: string;
  /** The shadowed side of a sheet, seen where Pages are stacked. */
  edge: string;
  scale: number;
  dark: boolean;
  reduceMotion: boolean;
  simpleNavigation: boolean;
}

export function chapterPalette(id: ChapterId | null) {
  return id ? stages[id] : PLAIN;
}

export function coverOf(id: ChapterId | null, dark: boolean) {
  const { cover, onCover, nightCover, onNightCover, mark } = covers[id ?? "plain"];
  return dark ? { fill: nightCover, ink: onNightCover, mark } : { fill: cover, ink: onCover, mark };
}

export function buildTheme(prefs: Preferences, systemDark: boolean, systemReduceMotion: boolean): Theme {
  const dark = prefs.mode === "dark" || (prefs.mode === "system" && systemDark);
  const palette = chapterPalette(prefs.chapter);
  return {
    colors: dark ? { ...semantic.dark } : { ...semantic.light, background: palette.surface },
    chapterId: prefs.chapter,
    chapter: palette,
    cover: coverOf(prefs.chapter, dark),
    line: dark ? "#3A3446" : "#E6E0EB",
    edge: dark ? "#5A5168" : "#C9C0D2",
    scale: { normal: 1, large: 1.2, larger: 1.45 }[prefs.textSize],
    dark,
    reduceMotion: prefs.reduceMotion || systemReduceMotion,
    simpleNavigation: prefs.simpleNavigation,
  };
}

const ThemeContext = createContext<Theme>(buildTheme(DEFAULT_PREFERENCES, false, false));

export function ThemeProvider({ preferences, children }: { preferences: Preferences; children: ReactNode }) {
  const systemDark = useColorScheme() === "dark";
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setSystemReduceMotion);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setSystemReduceMotion);
    return () => subscription.remove();
  }, []);
  const theme = useMemo(() => buildTheme(preferences, systemDark, systemReduceMotion), [preferences, systemDark, systemReduceMotion]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
