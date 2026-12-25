import { growPlant, plantBox, type PlantLeaf } from "@herpages/plant";
import { leafSource } from "./plant-pictures";

/** How many leaves the plant has by each chapter of life, and which of them are flowers. */
export const LEAVES_BY_CHAPTER = [2, 4, 7, 10, 14, 19, 25, 32, 40, 48] as const;
const FLOWERS = [6, 11, 16, 23, 30, 38, 45];

const pages = Array.from({ length: LEAVES_BY_CHAPTER.at(-1)! }, (_, i) => ({ id: `${i}`, isMilestone: FLOWERS.includes(i) }));
const plant = growPlant(pages);
const box = plantBox(plant);
/** The first chapter in which a leaf is there. */
const since = (index: number) => LEAVES_BY_CHAPTER.findIndex((count) => index < count);
/** The first chapter in which each stem is there: the main one always, a side stem with its first leaf. */
const lengths = LEAVES_BY_CHAPTER.map((count) => growPlant(pages.slice(0, count)));

const WIDTH = 460, HEIGHT = 630, SOIL = 470, FOOT = 236;
const SCALE = Math.min((WIDTH - 20) / box.width, (SOIL - 8) / box.height);

const x = (value: number) => FOOT + value * SCALE;
const y = (value: number) => SOIL + value * SCALE;

function Leaf({ leaf, stage }: { leaf: Omit<PlantLeaf, "id">; stage: number }) {
  const { src, turn } = leafSource(leaf.angle, leaf.tone);
  const view = leaf.size * SCALE * 2.2;
  return (
    <g transform={`translate(${x(leaf.x).toFixed(1)} ${y(leaf.y).toFixed(1)}) rotate(${turn.toFixed(1)})`}>
      <image className={`grows since-${stage}`} href={src} x={-view / 2} y={-view / 2} width={view} height={view} />
    </g>
  );
}

/**
 * The plant that grows with her. Choosing a later chapter of life opens more leaves and
 * flowers. Everything is placed with drawing attributes and style rules, so it needs no script.
 */
export function Plant() {
  return (
    <div className="plant" role="img" aria-label="A plant in a pot. It has more leaves and flowers in every later chapter of life.">
      <div className="pot" />
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
        {lengths.map(({ stems }, stage) => (
          <g key={stage} className={`stems only-${stage}`} transform={`translate(${FOOT} ${SOIL}) scale(${SCALE.toFixed(4)})`}>
            {(["deep", "side", "light"] as const).map((tone) => stems.map((stem) => <path key={tone + stem.d} className={tone} d={stem.d} strokeWidth={stem.width * { deep: 1, side: 0.68, light: 0.24 }[tone]} transform={`translate(${-stem.width * { deep: 0, side: 0.13, light: 0.24 }[tone]} 0)`} />))}
          </g>
        ))}
        {plant.seed.slice(0, 2).map((leaf, i) => <Leaf key={i} leaf={{ ...leaf, flower: false }} stage={0} />)}
        {plant.leaves.map((leaf, i) => (leaf.flower ? null : <Leaf key={leaf.id} leaf={leaf} stage={since(i)} />))}
      </svg>
      {plant.leaves.map((leaf, i) => (leaf.flower ? <span key={leaf.id} className={`flower at-${leaf.id} grows since-${since(i)}`} /> : null))}
    </div>
  );
}

const percent = (value: number, of: number) => `${((value / of) * 100).toFixed(2)}%`;
/** Where each flower stands. A flower takes the chapter's colour, so it is a background and not a picture in the drawing. */
export const flowerCss = plant.leaves.filter((leaf) => leaf.flower).map((leaf) => {
  const view = leaf.size * SCALE, turn = (leaf.angle * Math.PI) / 180;
  const left = x(leaf.x + Math.cos(turn) * leaf.size * 0.42) - view / 2, top = y(leaf.y + Math.sin(turn) * leaf.size * 0.42) - view / 2;
  return `.at-${leaf.id}{left:${percent(left, WIDTH)};top:${percent(top, HEIGHT)};width:${percent(view, WIDTH)}}`;
}).join("");
