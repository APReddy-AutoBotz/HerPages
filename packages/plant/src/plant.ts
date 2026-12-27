/**
 * The plant that grows with her. One leaf stands for one thing she did: a Page she wrote, a
 * step she finished or a goal she reached. It only ever grows. It never wilts, shows no
 * gaps and has no target.
 *
 * The plants are photographs of scanned real ones, taken as they gained one leaf at a time
 * (see model/). A leaf's place depends only on its number, so a new one never moves an old one.
 * Each stands on a table in front of a wall, in sun from the right, and has a picture of the
 * shade it throws on that wall for every number of leaves.
 */
import { SHAPES } from "./shapes.js";

type Four = readonly [number, number, number, number];

/** Everything is a part of the photograph's width or height, from its upper left corner. */
export interface KindShape {
  /** Width of the photograph to its height. */
  shape: number;
  /** How far down the photograph the wall behind the plant meets the table it stands on. */
  line: number;
  /** Left, top, right and bottom of the pot. */
  pot: Four;
  /** Left, top, width and height of the picture of the pot with its shadow. */
  base: Four;
  /** How high the plant reaches with no leaf, one leaf, two leaves, … */
  tops: readonly number[];
  /**
   * What each leaf adds, the middle of what can be seen of it, where its number goes, and how much room
   * the leaf has around that point, as a part of the photograph's height.
   */
  leaves: readonly { box: Four; tag: readonly [number, number]; room: number }[];
}

export type PlantKind = keyof typeof SHAPES;
export const PLANT_KINDS = Object.keys(SHAPES) as PlantKind[];
export const plantShape = (kind: PlantKind): KindShape => SHAPES[kind];
export const mostLeaves = (kind: PlantKind) => SHAPES[kind].leaves.length;

/** What she says matters to her has its own plant. Whoever has not said gets the one with heart-shaped leaves. */
const KIND_OF = { learning: "shrub", work: "money", health: "zebra", making: "periwinkle", people: "heart", helping: "anthurium" } as const satisfies Record<string, PlantKind>;
export type Hope = keyof typeof KIND_OF;
export const kindOf = (hope: Hope | null | undefined): PlantKind => (hope ? KIND_OF[hope] : "heart");

export interface Leaf<T> {
  /** 1 for the first thing she did, and so on. It never changes and it is never compared with anybody's. */
  number: number;
  item: T;
}
export interface GrownPlant<T> {
  kind: PlantKind;
  leaves: Leaf<T>[];
}

/** When a plant is full the next leaf starts another beside it, of the next kind. `grown` is oldest first. */
export function plantsOf<T>(first: PlantKind, grown: readonly T[]): GrownPlant<T>[] {
  const plants: GrownPlant<T>[] = [];
  let at = PLANT_KINDS.indexOf(first), done = 0;
  do {
    const kind = PLANT_KINDS[at++ % PLANT_KINDS.length]!;
    const leaves = grown.slice(done, done + mostLeaves(kind)).map((item, i) => ({ number: done + i + 1, item }));
    plants.push({ kind, leaves });
    done += leaves.length;
  } while (done < grown.length);
  return plants;
}

export interface Placed {
  /** The whole photograph on the screen, in points. */
  left: number;
  top: number;
  width: number;
  height: number;
  /** How much of the space it needs from the ground up. */
  needs: number;
}

/**
 * Makes a plant with `count` leaves as large as its space allows, standing in the middle.
 * A plant that is still low leaves no gap above it: what it does not need is not there.
 */
export function placePlant(kind: PlantKind, count: number, space: { width: number; height: number }): Placed {
  const { shape, pot, tops } = SHAPES[kind];
  const reach = tops[Math.min(count, tops.length - 1)]!, foot = 10;
  // The photograph's own edges are empty, so they may reach a little past the space.
  const height = Math.min((space.height - foot) / (pot[3] - reach + 0.015), (space.width * 1.1) / shape, (space.width * 0.42) / ((pot[2] - pot[0]) * shape));
  const width = height * shape, needs = Math.min(space.height, (pot[3] - reach + 0.015) * height + foot);
  return { left: (space.width - width) / 2, top: needs - foot - pot[3] * height, width, height, needs };
}

/** The picture of a plant's shade is this much wider than its photograph and ends at the same right edge, because the shade falls to the left. */
export const SHADE_WIDER = 1.6;

/** How far above the lower edge of its space the wall behind a placed plant meets the table. */
export const tableLine = (kind: PlantKind, placed: Placed): number => placed.needs - placed.top - SHAPES[kind].line * placed.height;

/** The leaf whose number is nearest to where she pressed, or null if she pressed beside the plant. */
export function leafAt(kind: PlantKind, count: number, placed: Placed, x: number, y: number, reach = 44): number | null {
  let best: number | null = null, nearest = reach;
  SHAPES[kind].leaves.slice(0, count).forEach(({ tag }, i) => {
    const away = Math.hypot(placed.left + tag[0] * placed.width - x, placed.top + tag[1] * placed.height - y);
    if (away < nearest) [best, nearest] = [i, away];
  });
  return best;
}
