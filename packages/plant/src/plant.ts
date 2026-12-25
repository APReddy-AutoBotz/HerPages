/**
 * The plant that grows with her: one leaf for every Page she has written, and a flower
 * for every Page she marked as a milestone. It only ever grows. It never wilts, shows
 * no gaps and has no target.
 *
 * A leaf's place depends only on its position in the order of Pages, so a plant looks
 * the same every time it is drawn and a new Page never moves an old leaf along its stem.
 */

export interface PlantPage {
  id: string;
  isMilestone: boolean;
}

export interface PlantStem {
  d: string;
  width: number;
}

export interface PlantLeaf {
  id: string;
  x: number;
  y: number;
  /** Degrees; 0 points right, -90 points up. */
  angle: number;
  size: number;
  /** Which of the two leaf shapes, so neighbours can be told apart. */
  tone: 0 | 1;
  flower: boolean;
}

export interface Plant {
  stems: PlantStem[];
  /** Oldest first. A plant without Pages has none. */
  leaves: PlantLeaf[];
  /** The two first leaves of a seedling, and the bud at the top. They stand for no Page. */
  seed: Omit<PlantLeaf, "id" | "flower">[];
}

/** A plant this full already reads as many Pages; past it, one leaf stands for several. */
export const MOST_LEAVES = 64;

const GAP = 25, BRANCH_GAP = 21;
/** Where each side stem leaves the main one, which way it goes, and after how many Pages it starts. */
const BRANCHES = [
  { node: 2, side: 1, from: 8 },
  { node: 3, side: -1, from: 11 },
  { node: 5, side: 1, from: 17 },
  { node: 6, side: -1, from: 22 },
  { node: 8, side: 1, from: 29 },
  { node: 9, side: -1, from: 34 },
  { node: 11, side: 1, from: 41 },
  { node: 12, side: -1, from: 45 },
] as const;
const PER_BRANCH = 6, ON_MAIN = MOST_LEAVES - BRANCHES.length * PER_BRANCH;

/** -1 is the main stem. */
const ORDER = [
  ...Array.from({ length: ON_MAIN }, (_, k) => ({ axis: -1, k, when: k < 8 ? k : 8 + (k - 8) * 5.2 })),
  ...BRANCHES.flatMap(({ from }, axis) => Array.from({ length: PER_BRANCH }, (_, k) => ({ axis, k, when: from + k * 3.4 }))),
].sort((a, b) => a.when - b.when || a.axis - b.axis);

interface Point { x: number; y: number }
const round = (value: number) => Math.round(value * 100) / 100;

const mainAt = (length: number): Point & { angle: number } => {
  const x = 11 * Math.sin(length / 62), slope = (11 / 62) * Math.cos(length / 62);
  return { x, y: -length, angle: Math.atan2(-1, slope) };
};
const nodeAt = (k: number) => 34 + k * GAP;

/** A side stem leaves at a slant and turns up towards the light. */
function branchAt(axis: number, length: number): Point & { angle: number } {
  const { node, side } = BRANCHES[axis]!;
  const start = mainAt(nodeAt(node) + 8);
  let { x, y } = start, angle = 0;
  const reach = PER_BRANCH * BRANCH_GAP;
  const steps = Math.max(1, Math.ceil(length / 4));
  for (let i = 0; i <= steps; i++) {
    const t = ((i / steps) * length) / reach;
    angle = -Math.PI / 2 + side * (1.08 - 0.62 * t);
    if (i < steps) {
      x += (Math.cos(angle) * length) / steps;
      y += (Math.sin(angle) * length) / steps;
    }
  }
  return { x, y, angle };
}

function curve(at: (length: number) => Point, length: number): string {
  const steps = Math.max(2, Math.ceil(length / 14));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const { x, y } = at((length * i) / steps);
    return `${i === 0 ? "M" : "L"}${round(x)} ${round(y)}`;
  }).join("");
}

/** Past the fullest plant, neighbours share a leaf, and it flowers if any of them is a milestone. */
function thin(pages: readonly PlantPage[]): readonly PlantPage[] {
  if (pages.length <= MOST_LEAVES) return pages;
  return Array.from({ length: MOST_LEAVES }, (_, i) => {
    const group = pages.slice(Math.floor((i * pages.length) / MOST_LEAVES), Math.floor(((i + 1) * pages.length) / MOST_LEAVES));
    return { id: group[0]!.id, isMilestone: group.some((page) => page.isMilestone) };
  });
}

/** Coordinates start at the foot of the stem, with y going up into the negative. `pages` is oldest first. */
export function growPlant(pages: readonly PlantPage[]): Plant {
  const shown = thin(pages);
  const longest = new Map<number, number>([[-1, 0]]);
  const leaves = shown.map((page, i): PlantLeaf => {
    const { axis, k } = ORDER[i]!;
    longest.set(axis, Math.max(longest.get(axis) ?? 0, k + 1));
    const main = axis < 0;
    const at = main ? mainAt(nodeAt(k)) : branchAt(axis, 16 + k * BRANCH_GAP);
    const side = main ? (k % 2 === 0 ? 1 : -1) : (k % 2 === 0 ? 1 : -1) * BRANCHES[axis]!.side;
    const size = main ? 58 - k * 1.1 : 45 - k * 1.8;
    const lean = main ? 0.98 - k * 0.012 : 0.8;
    return {
      id: page.id, x: round(at.x), y: round(at.y), angle: round(((at.angle + side * lean) * 180) / Math.PI), size: round(size),
      tone: ((i + axis + 1) % 2) as 0 | 1, flower: page.isMilestone,
    };
  });
  const height = longest.get(-1) === 0 ? 40 : nodeAt(longest.get(-1)! - 1) + 15;
  const top = mainAt(height);
  const stems: PlantStem[] = [
    { d: curve(mainAt, height), width: 4 + Math.min(2, shown.length / 26) },
    ...[...longest].filter(([axis]) => axis >= 0).map(([axis, count]) => ({ d: curve((l) => branchAt(axis, l), 16 + (count - 1) * BRANCH_GAP + 2), width: 2.9 })),
  ];
  const foot = mainAt(17);
  return {
    stems,
    leaves,
    seed: [
      { x: round(foot.x), y: round(foot.y), angle: -28, size: 30, tone: 1 },
      { x: round(foot.x), y: round(foot.y), angle: -152, size: 30, tone: 0 },
      { x: round(top.x), y: round(top.y), angle: round((top.angle * 180) / Math.PI + 10), size: 26, tone: 1 },
    ],
  };
}

export interface Box { x: number; y: number; width: number; height: number }

/** The smallest box around the whole plant, always reaching down to the foot of the stem. */
export function plantBox({ leaves, seed }: Plant): Box {
  let left = -24, right = 24, top = -70;
  for (const { x, y, angle, size, ...rest } of [...leaves, ...seed]) {
    const turn = (angle * Math.PI) / 180, reach = "flower" in rest && rest.flower ? size * 1.05 : size;
    left = Math.min(left, x - 4, x + Math.cos(turn) * reach - 5);
    right = Math.max(right, x + 4, x + Math.cos(turn) * reach + 5);
    top = Math.min(top, y + Math.sin(turn) * reach - 6);
  }
  return { x: round(left), y: round(top), width: round(right - left), height: round(-top) };
}
