import { semantic, stages } from "@herpages/design-tokens";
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

describe("TST-015 / TST-059: every chapter stays readable", () => {
  for (const chapter of [null, ...(Object.keys(stages) as (keyof typeof stages)[])]) {
    for (const mode of ["light", "dark"] as const) {
      it(`${chapter ?? "plain"} in ${mode}`, () => {
        const { colors, sky, tint } = buildTheme({ ...DEFAULT_PREFERENCES, chapter, mode }, false, false);
        // The sky melts into the page, so whatever is readable on both ends is readable in between.
        for (const background of [sky, tint, colors.background, colors.surface]) {
          for (const text of [colors.text, colors.mutedText, colors.action, colors.danger, colors.success, colors.warning]) {
            expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
          }
          expect(contrast(colors.border, background)).toBeGreaterThanOrEqual(3);
        }
        expect(contrast(colors.onAction, colors.action)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(colors.action, tint)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(colors.focus, colors.background)).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it("keeps status colours fixed whatever chapter is chosen", () => {
    const { colors } = buildTheme({ ...DEFAULT_PREFERENCES, chapter: "wonder", mode: "light" }, true, false);
    expect(colors.danger).toBe(semantic.light.danger);
  });
});
