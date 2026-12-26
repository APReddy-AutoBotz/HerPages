import type { LifecycleStageId } from "@herpages/contracts";
import { mix, semantic, skies, stages } from "@herpages/design-tokens";
import type { GoalArea } from "@herpages/vault-core";
import { speak, type Language } from "@/copy";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo, Platform, useColorScheme } from "react-native";

export type ChapterId = LifecycleStageId;
export type TextSize = "normal" | "large" | "larger";

export interface Preferences {
  language: Language;
  chapter: ChapterId | null;
  /** What she says matters most to her now. It chooses the kind of her plant and nothing else. */
  matters: GoalArea | null;
  mode: "system" | "light" | "dark";
  textSize: TextSize;
  simpleNavigation: boolean;
  reduceMotion: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = { language: "en", chapter: null, matters: null, mode: "system", textSize: "normal", simpleNavigation: false, reduceMotion: false };

type SemanticColors = { [K in keyof typeof semantic.light]: string };

export interface Theme {
  colors: SemanticColors;
  chapterId: ChapterId | null;
  /** The colour at the top of a screen. It melts into the page; ordinary text is readable on all of it. */
  sky: string;
  /** Behind an icon or a chosen tab, always with `colors.action` on it. */
  tint: string;
  /** Quiet card edges and the lines between rows. Decoration, so it carries no contrast duty. */
  line: string;
  language: Language;
  scale: number;
  dark: boolean;
  reduceMotion: boolean;
  simpleNavigation: boolean;
}

/** The colours of one chapter, for the screen itself or for a sample of it in a list. */
export function skyOf(id: ChapterId | null, dark: boolean) {
  const { sky, nightSky, action, nightAction } = skies[id ?? "plain"];
  return dark ? { sky: nightSky, action: nightAction } : { sky, action };
}

export function buildTheme(prefs: Preferences, systemDark: boolean, systemReduceMotion: boolean): Theme {
  const dark = prefs.mode === "dark" || (prefs.mode === "system" && systemDark);
  const { sky, action } = skyOf(prefs.chapter, dark);
  return {
    // What can be pressed takes the chapter's colour. What says "good", "careful" or "wrong" never does.
    colors: dark ? { ...semantic.dark, action } : { ...semantic.light, action, background: prefs.chapter ? stages[prefs.chapter].surface : semantic.light.background },
    chapterId: prefs.chapter,
    sky,
    tint: mix(action, dark ? semantic.dark.surface : "#FFFFFF", dark ? 0.16 : 0.11),
    line: dark ? "#3A3446" : "#E6E0EB",
    language: prefs.language,
    scale: { normal: 1, large: 1.2, larger: 1.45 }[prefs.textSize],
    dark,
    reduceMotion: prefs.reduceMotion || systemReduceMotion,
    simpleNavigation: prefs.simpleNavigation,
  };
}

const ThemeContext = createContext<Theme>(buildTheme(DEFAULT_PREFERENCES, false, false));

export function ThemeProvider({ preferences, children }: { preferences: Preferences; children: ReactNode }) {
  speak(preferences.language);
  const systemDark = useColorScheme() === "dark";
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setSystemReduceMotion);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setSystemReduceMotion);
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (Platform.OS === "web") document.documentElement.lang = preferences.language;
  }, [preferences.language]);
  const theme = useMemo(() => buildTheme(preferences, systemDark, systemReduceMotion), [preferences, systemDark, systemReduceMotion]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
