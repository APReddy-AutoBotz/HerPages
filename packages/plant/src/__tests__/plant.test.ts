import { describe, expect, it } from "vitest";
import { growPlant, MOST_LEAVES, plantBox } from "../index.js";

const pages = (count: number, milestones: number[] = []) => Array.from({ length: count }, (_, i) => ({ id: `page-${i}`, isMilestone: milestones.includes(i) }));

describe("the plant that grows with her", () => {
  it("has a leaf for every Page, in order, and a flower for every milestone", () => {
    const { leaves } = growPlant(pages(12, [3, 9]));
    expect(leaves.map((leaf) => leaf.id)).toEqual(pages(12).map((page) => page.id));
    expect(leaves.filter((leaf) => leaf.flower).map((leaf) => leaf.id)).toEqual(["page-3", "page-9"]);
  });

  it("is a seedling before the first Page", () => {
    const plant = growPlant([]);
    expect(plant.leaves).toEqual([]);
    expect(plant.seed).toHaveLength(3);
    expect(plant.stems).toHaveLength(1);
  });

  it("never moves an old leaf when a new Page is written", () => {
    const full = growPlant(pages(MOST_LEAVES)).leaves;
    for (let count = 1; count < MOST_LEAVES; count++) expect(growPlant(pages(count)).leaves).toEqual(full.slice(0, count));
  });

  it("only ever gets bigger", () => {
    let last = 0;
    for (let count = 0; count <= MOST_LEAVES; count++) {
      const { width, height } = plantBox(growPlant(pages(count)));
      expect(width * height).toBeGreaterThanOrEqual(last);
      last = width * height;
    }
  });

  it("gives no two leaves the same place", () => {
    const { leaves } = growPlant(pages(MOST_LEAVES));
    expect(new Set(leaves.map(({ x, y }) => `${x},${y}`)).size).toBe(MOST_LEAVES);
  });

  it("shares leaves among many Pages and never loses a milestone", () => {
    const { leaves } = growPlant(pages(1000, [777]));
    expect(leaves).toHaveLength(MOST_LEAVES);
    expect(leaves.filter((leaf) => leaf.flower)).toHaveLength(1);
  });

  it("stands on the ground and fits in its box", () => {
    for (const count of [0, 1, 9, 30, 64]) {
      const plant = growPlant(pages(count, [0, 8, 20]));
      const box = plantBox(plant);
      expect(box.y + box.height).toBe(0);
      for (const { x, y } of [...plant.leaves, ...plant.seed]) {
        expect(x).toBeGreaterThan(box.x);
        expect(x).toBeLessThan(box.x + box.width);
        expect(y).toBeGreaterThan(box.y);
        expect(y).toBeLessThan(0);
      }
    }
  });
});
