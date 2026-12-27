import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { brand, mix, room, roomOf, rooms, semantic, stages, spacing, radii } from "../index.js";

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

  it("gives every chapter, and no chapter, a room of its own: a wall, the light on it and a colour to press by night", () => {
    expect(Object.keys(rooms).sort()).toEqual(["plain", ...Object.keys(stages)].sort());
    for (const part of ["wall", "light", "nightAction"] as const) {
      expect(new Set(Object.values(rooms).map((one) => one[part])).size).toBe(11);
      for (const one of Object.values(rooms)) expect(one[part]).toMatch(/^#[0-9A-F]{6}$/);
    }
    // Glass lets the room through, and never so much that the words on it get lost.
    expect(room.glass).toBeGreaterThanOrEqual(0.6);
    expect(room.glass).toBeLessThan(room.barGlass);
    expect(room.barGlass).toBeLessThan(1);
  });

  it("has the same rooms in the written tokens as in the code", () => {
    const written = JSON.parse(readFileSync(new URL("../../../../docs/02-design/tokens.json", import.meta.url), "utf8"));
    expect(written.rooms).toEqual(Object.fromEntries(Object.entries(rooms).map(([id, { wall, light, nightAction }]) => [id, { wall, light, nightAction }])));
    expect(written.room).toEqual(room);
  });

  it("darkens a room at night, and by day presses with the colour of the wall", () => {
    expect(roomOf(null, false)).toEqual({ wall: rooms.plain.wall, light: rooms.plain.light, action: rooms.plain.wall });
    expect(roomOf("rise", true)).toEqual({ wall: rooms.rise.nightWall, light: rooms.rise.nightLight, action: rooms.rise.nightAction });
  });

  it("keeps what is written on glass readable in every room, whatever lies behind the glass", () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (one: string, other: string) => (Math.max(light(one), light(other)) + 0.05) / (Math.min(light(one), light(other)) + 0.05);
    for (const id of Object.keys(rooms) as (keyof typeof rooms)[]) {
      for (const dark of [false, true]) {
        const { wall, light: sunlit } = roomOf(id, dark), pearl = dark ? semantic.dark.text : room.onWall;
        // The brightest thing behind a pane is the sunlit wall, and the darkest is the table in the shade.
        for (const behind of [sunlit, wall, mix(wall, "#000000", room.table)]) {
          const glass = mix(wall, behind, room.glass);
          const setIn = dark ? mix("#FFFFFF", glass, room.setIn.night) : mix("#000000", glass, room.setIn.day);
          // Large lettering stands on the glass itself. Small names stand on a pill that is set into it.
          expect(contrast(pearl, glass), `${id} ${dark ? "by night" : "by day"}: large lettering on glass`).toBeGreaterThanOrEqual(3);
          expect(contrast(pearl, setIn), `${id} ${dark ? "by night" : "by day"}: a name on a pill`).toBeGreaterThanOrEqual(4.5);
        }
        // The pill that is chosen is pearl, with the wall's colour on it.
        expect(contrast(wall, pearl), `${id} ${dark ? "by night" : "by day"}: the chosen pill`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("mixes two colours", () => {
    expect(mix("#FFFFFF", "#000000", 0.5)).toBe("#808080");
    expect(mix("#5443B4", "#FFFFFF", 1)).toBe("#5443B4");
  });
});
