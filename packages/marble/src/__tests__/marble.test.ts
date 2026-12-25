import { covers } from "@herpages/design-tokens";
import { describe, expect, it } from "vitest";
import { contrast, GLASS_IN_INK, glassOver, marbling, MOST_DROPS, mix, pageDrops, underGlass, type MarbleChapter } from "../index";

const chapters = Object.keys(covers) as MarbleChapter[];
const pages = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, isMilestone: i % 5 === 4 }));

describe("words on glass", () => {
  it("are measured the way the accessibility guidelines measure", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrast("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  });
  it.each(chapters.flatMap((chapter) => [[chapter, false], [chapter, true]] as const))("can be read over any ink that drifts under them: %s, night %s", (chapter, night) => {
    const { cover, onCover, nightCover, onNightCover } = covers[chapter];
    const [fill, words] = night ? [nightCover, onNightCover] : [cover, onCover];
    for (const ink of underGlass(chapter, night, true)) {
      expect(contrast(words, mix(mix(ink, fill, GLASS_IN_INK), fill, glassOver(chapter, night, true))), `${ink}, moving`).toBeGreaterThanOrEqual(4.5);
    }
    for (const ink of underGlass(chapter, night, false)) {
      expect(contrast(words, mix(ink, fill, glassOver(chapter, night, false))), `${ink}, still`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the paper", () => {
  it("has a pattern and six inks for every chapter, the first of them the cover's own colour", () => {
    expect(Object.keys(marbling).sort()).toEqual([...chapters].sort());
    for (const chapter of chapters) expect(marbling[chapter].inks[0]).toBe(covers[chapter].cover);
  });
});

describe("drops", () => {
  it("fall in the same places every time the same book is opened", () => {
    expect(pageDrops(pages(9), 9, 390, 200)).toEqual(pageDrops(pages(9), 9, 390, 200));
  });
  it("stay where they are when another Page is added", () => {
    const before = pageDrops(pages(6), 6, 390, 200);
    expect(pageDrops(pages(7), 7, 390, 200).slice(0, 6)).toEqual(before);
  });
  it("never crowd the paper, and stay on it", () => {
    const drops = pageDrops(pages(200), 5000, 390, 200);
    expect(drops).toHaveLength(MOST_DROPS);
    for (const { x, y } of drops) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(390);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(200);
    }
  });
});
