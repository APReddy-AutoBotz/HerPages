import { describe, it, expect } from "vitest";
import { brand, mix, skies, semantic, stages, spacing, radii } from "../index.js";

describe("design tokens", () => {
  it("preserves brand name and tagline", () => {
    expect(brand.name).toBe("HerPages");
    expect(brand.tagline).toBe("An app that grows with her.");
  });

  it("provides all 10 lifecycle stage palettes", () => {
    const stageIds = Object.keys(stages);
    expect(stageIds).toHaveLength(10);
    expect(stageIds).toContain("first_pages");
    expect(stageIds).toContain("evergreen");
  });

  it("light and dark themes share core keys", () => {
    const lightKeys = new Set(Object.keys(semantic.light));
    const darkKeys = new Set(Object.keys(semantic.dark));
    for (const key of darkKeys) {
      expect(lightKeys.has(key)).toBe(true);
    }
  });

  it("uses 8px spacing system", () => {
    expect(spacing).toContain(8);
    expect(spacing).toContain(16);
  });

  it("makes anything to press rounder than a card", () => {
    expect(radii.card).toBeLessThan(radii.control);
    expect(radii.control).toBeGreaterThan(48);
  });

  it("gives every chapter, and no chapter, its own sky and its own colour to press", () => {
    expect(Object.keys(skies).sort()).toEqual(["plain", ...Object.keys(stages)].sort());
    expect(new Set(Object.values(skies).map((s) => s.sky)).size).toBe(11);
    expect(new Set(Object.values(skies).map((s) => s.action)).size).toBe(11);
  });

  it("mixes two colours", () => {
    expect(mix("#FFFFFF", "#000000", 0.5)).toBe("#808080");
    expect(mix("#5443B4", "#FFFFFF", 1)).toBe("#5443B4");
  });
});
