import { mix, room, semantic, stages } from "@herpages/design-tokens";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ AccessibilityInfo: {}, useColorScheme: () => "light" }));
const { DEFAULT_PREFERENCES, buildTheme } = await import("./theme");

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** What is seen where a see-through colour (`#RRGGBBAA`) lies over a solid one. */
const over = (wash: string, under: string) => mix(wash.slice(0, 7), under, parseInt(wash.slice(7, 9), 16) / 255);

describe("TST-015 / TST-059: every chapter stays readable", () => {
  for (const chapter of [null, ...(Object.keys(stages) as (keyof typeof stages)[])]) {
    for (const mode of ["light", "dark"] as const) {
      const theme = buildTheme({ ...DEFAULT_PREFERENCES, chapter, mode }, false, false);

      it(`${chapter ?? "plain"} in ${mode}: on paper`, () => {
        const { colors, tint, panel } = theme.grounds.paper;
        expect(theme.colors).toBe(colors);
        for (const background of [tint, panel, colors.background, colors.surface]) {
          for (const text of [colors.text, colors.mutedText, colors.action, colors.danger, colors.success, colors.warning]) {
            expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
          }
          expect(contrast(colors.border, background)).toBeGreaterThanOrEqual(3);
        }
        expect(contrast(colors.onAction, colors.action)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(colors.focus, colors.background)).toBeGreaterThanOrEqual(3);
      });

      it(`${chapter ?? "plain"} in ${mode}: on the wall and on the table`, () => {
        const { colors, tint } = theme.grounds.wall;
        for (const ground of [theme.wall, theme.table, over(tint, theme.wall), over(tint, theme.table)]) {
          // Everything on the wall is one pearl, whatever it says.
          for (const text of [colors.text, colors.mutedText, colors.action, colors.danger, colors.success, colors.warning, colors.border, colors.focus]) {
            expect(contrast(text, ground)).toBeGreaterThanOrEqual(4.5);
          }
        }
        // What is pressed there is a pearl shape with the wall's colour on it.
        expect(contrast(colors.onAction, colors.action)).toBeGreaterThanOrEqual(4.5);
      });

      it(`${chapter ?? "plain"} in ${mode}: on glass`, () => {
        const pearl = theme.grounds.wall.colors.text;
        // Glass in front of the wall carries large lettering only. The brightest thing behind it is the sunlit wall.
        for (const behind of [theme.light, theme.wall, theme.table]) expect(contrast(pearl, mix(theme.wall, behind, room.glass))).toBeGreaterThanOrEqual(3);
        // The bar carries small names, over paper and over her room.
        const { colors } = theme.grounds.paper;
        for (const behind of [theme.light, theme.wall, theme.table, colors.background, colors.surface]) {
          expect(contrast(colors.text, mix(theme.barGlass, behind, room.barGlass))).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  it("keeps status colours fixed on paper whatever chapter is chosen", () => {
    const { colors } = buildTheme({ ...DEFAULT_PREFERENCES, chapter: "wonder", mode: "light" }, true, false);
    expect(colors.danger).toBe(semantic.light.danger);
  });

  it("starts every screen on paper", () => {
    expect(buildTheme(DEFAULT_PREFERENCES, false, false).ground).toBe("paper");
  });
});
