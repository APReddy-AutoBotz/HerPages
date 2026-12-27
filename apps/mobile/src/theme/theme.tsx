import type { LifecycleStageId } from "@herpages/contracts";
import { mix, room, roomOf, semantic, stages } from "@herpages/design-tokens";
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

/** What words stand on: the paper of a page, or the wall of her room and the glass in front of it. */
export type GroundId = "paper" | "wall";
interface Ground {
  colors: SemanticColors;
  /** Behind an icon or a chosen tab, always with `colors.action` on it. */
  tint: string;
  /** One thing with its words, set off quietly from the ground around it. */
  panel: string;
  /** Quiet edges and the lines between rows. Decoration, so it carries no contrast duty. */
  line: string;
}

export interface Theme extends Ground {
  ground: GroundId;
  grounds: Record<GroundId, Ground>;
  chapterId: ChapterId | null;
  /** The wall of her room, behind the top of every screen. At night it is nearly dark. */
  wall: string;
  /** The same wall where the sun falls on it, or at night the moon. No word stands on it alone. */
  light: string;
  /** The table her plant stands on, and what lies on it. */
  table: string;
  /** The glass of the floating bar, before anything shows through it. */
  barGlass: string;
  language: Language;
  scale: number;
  dark: boolean;
  reduceMotion: boolean;
  simpleNavigation: boolean;
}

export const seeThrough = (hex: string, part: number) => `${hex}${Math.round(part * 255).toString(16).padStart(2, "0")}`;

export function buildTheme(prefs: Preferences, systemDark: boolean, systemReduceMotion: boolean): Theme {
  const dark = prefs.mode === "dark" || (prefs.mode === "system" && systemDark);
  const { wall, light, action } = roomOf(prefs.chapter, dark);
  // What can be pressed takes the chapter's colour. What says "good", "careful" or "wrong" never does.
  const paper: SemanticColors = dark ? { ...semantic.dark, action } : { ...semantic.light, action, background: prefs.chapter ? stages[prefs.chapter].surface : semantic.light.background };
  // On the wall everything is pearl, and what is pressed there is a pearl shape with the wall's colour on it.
  // A track or a disc on the wall is set into it a little deeper, so that pearl words on it stay as clear as on the wall.
  const pearl = dark ? semantic.dark.text : room.onWall, faint = dark ? seeThrough("#FFFFFF", room.setIn.night) : seeThrough("#000000", room.setIn.day);
  const onWall: SemanticColors = {
    ...paper, background: wall, surface: faint, text: pearl, mutedText: pearl, action: pearl, onAction: wall, border: pearl, focus: pearl,
    success: pearl, warning: pearl, danger: pearl, successSurface: faint, warningSurface: faint, dangerSurface: faint,
  };
  const grounds: Record<GroundId, Ground> = {
    paper: {
      colors: paper,
      tint: mix(action, dark ? semantic.dark.surface : "#FFFFFF", dark ? 0.16 : 0.11),
      panel: dark ? semantic.dark.surface : mix(action, paper.background, 0.06),
      line: mix(paper.text, paper.background, dark ? 0.2 : 0.12),
    },
    wall: { colors: onWall, tint: faint, panel: faint, line: seeThrough("#FFFFFF", dark ? 0.16 : 0.26) },
  };
  return {
    ...grounds.paper,
    ground: "paper",
    grounds,
    chapterId: prefs.chapter,
    wall,
    light,
    table: mix(wall, "#000000", room.table),
    barGlass: dark ? semantic.dark.surface : "#FFFAF3",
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

/** Everything inside reads its colours for this ground: pearl on the wall and on glass, ink on paper. */
export function Ground({ on, children }: { on: GroundId; children: ReactNode }) {
  const theme = useTheme();
  const value = useMemo(() => (theme.ground === on ? theme : { ...theme, ...theme.grounds[on], ground: on }), [theme, on]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
/** For a shape that is paper wherever it lies, such as a field to write in. */
export const usePaper = (): Ground => useTheme().grounds.paper;
