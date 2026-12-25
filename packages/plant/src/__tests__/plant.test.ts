import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { kindOf, leafAt, mostLeaves, placePlant, PLANT_KINDS, plantShape, plantsOf } from "../index.js";

const things = (count: number) => Array.from({ length: count }, (_, i) => `thing ${i + 1}`);
const pictures = new Set(readdirSync(new URL("../../pictures", import.meta.url)));

describe("the plant that grows with her", () => {
  it("has one numbered leaf for each thing she did, in order", () => {
    const [plant, ...more] = plantsOf("heart", things(5));
    expect(more).toEqual([]);
    expect(plant!.leaves).toEqual(things(5).map((item, i) => ({ number: i + 1, item })));
  });

  it("is a pot of earth before the first leaf", () => {
    expect(plantsOf("money", [])).toEqual([{ kind: "money", leaves: [] }]);
  });

  it("never moves or renumbers an old leaf when there is a new one", () => {
    const all = plantsOf("shrub", things(150));
    for (let count = 1; count <= 150; count++) {
      const now = plantsOf("shrub", things(count));
      now.forEach((plant, i) => {
        expect(plant.kind).toBe(all[i]!.kind);
        expect(plant.leaves).toEqual(all[i]!.leaves.slice(0, plant.leaves.length));
        if (i < now.length - 1) expect(plant.leaves).toHaveLength(mostLeaves(plant.kind));
      });
      expect(now.at(-1)!.leaves.length).toBeGreaterThan(0);
    }
  });

  it("has another plant for everything she can say matters to her", () => {
    const kinds = (["learning", "work", "health", "making", "people", "helping"] as const).map(kindOf);
    expect(new Set(kinds).size).toBe(6);
    expect(kindOf(null)).toBe("heart");
  });

  it.each(PLANT_KINDS)("%s has a picture for the pot and for every leaf, and all of it lies inside the photograph", (kind) => {
    const { leaves, tops, base } = plantShape(kind);
    expect(tops).toHaveLength(leaves.length + 1);
    for (let n = 0; n <= leaves.length; n++) expect(pictures).toContain(`${kind}-${n}.webp`);
    for (const [x, y, w, h] of [base, ...leaves.map((leaf) => leaf.box)]) {
      expect(Math.min(x, y, w, h)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x + w, y + h)).toBeLessThanOrEqual(1.001);
    }
    // It never gets lower.
    tops.forEach((top, n) => expect(top).toBeLessThanOrEqual(tops[n - 1] ?? 1));
  });

  it.each(PLANT_KINDS)("%s keeps its numbers apart and finds the leaf that is pressed", (kind) => {
    const most = mostLeaves(kind), space = { width: 380, height: 420 }, placed = placePlant(kind, most, space);
    plantShape(kind).leaves.forEach(({ tag }, i) => expect(leafAt(kind, most, placed, placed.left + tag[0] * placed.width, placed.top + tag[1] * placed.height)).toBe(i));
    expect(leafAt(kind, most, placed, -200, -200)).toBeNull();
  });

  it("stands inside its space at every size", () => {
    for (const kind of PLANT_KINDS) for (let count = 0; count <= mostLeaves(kind); count++) for (const space of [{ width: 230, height: 230 }, { width: 380, height: 420 }, { width: 280, height: 150 }]) {
      const { pot, tops } = plantShape(kind), placed = placePlant(kind, count, space);
      expect(placed.top + tops[count]! * placed.height).toBeGreaterThanOrEqual(0);
      expect(placed.top + pot[3] * placed.height).toBeLessThanOrEqual(placed.needs);
      expect(placed.needs).toBeLessThanOrEqual(space.height);
      expect(placed.left + pot[0] * placed.width).toBeGreaterThanOrEqual(0);
    }
  });
});
