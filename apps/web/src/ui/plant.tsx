import { mostLeaves, plantShape, SHADE_WIDER } from "@herpages/plant";
import { CHAPTERS } from "./chapters";
import { BLOSSOMS, KIND, PLANT, ROOM, SHADES } from "./plant-pictures";

/** How many leaves the plant has by each chapter of life. The last one is the leaf of the Page beside it. */
export const LEAVES_BY_CHAPTER = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20] as const;
/** Milestones, which have a flower. */
const FLOWERS = [4, 7, 12, 15, 20];

const { shape, line, base, leaves, tops } = plantShape(KIND);
const HEIGHT = 720, WIDTH = HEIGHT * shape, TOP = Math.max(0, tops.at(-1)! * HEIGHT - 24), FLOWER = 104;
const round = (value: number) => Math.round(value * 10) / 10;
const at = ([x, y, w, h]: readonly [number, number, number, number]) => ({ x: round(x * WIDTH), y: round(y * HEIGHT), width: round(w * WIDTH), height: round(h * HEIGHT) });
const grown = leaves.slice(0, Math.min(mostLeaves(KIND), LEAVES_BY_CHAPTER.at(-1)!));
/** The first chapter in which a leaf is there. */
const since = (index: number) => LEAVES_BY_CHAPTER.findIndex((count) => index < count);
/** How far down the box of the plant something is that is this far down its photograph. */
const down = (part: number) => (part * HEIGHT - TOP) / (HEIGHT - TOP);
/** The shade of the plant on the wall is a wider picture that ends at the same right edge, because the sun comes from the right. */
const SHADE = { x: round(-(SHADE_WIDER - 1) * WIDTH), y: 0, width: round(SHADE_WIDER * WIDTH), height: HEIGHT };
/** A drop is as large as its leaf has room for. In its picture it is three quarters of the width. */
const drop = (room: number) => Math.min(46, Math.max(34, room * HEIGHT * 1.6)) * (128 / 96);

/** Where things are in the box of the plant, as parts of it, for the style rules that hang the room and the labels on it. */
export const PLACE = {
  /** The box's height to its width, and how far down it the wall meets the table. */
  shape: (HEIGHT - TOP) / WIDTH,
  line: down(line),
  /** For each chapter, how far right its newest leaf is and how high the plant reaches by then. */
  newest: LEAVES_BY_CHAPTER.map((count) => ({ x: leaves[count - 1]!.tag[0], top: down(tops[count]!) })),
};

/**
 * The plant that grows with her, in her room: photographs of a scanned real one, one for each leaf, on a table in
 * the sun. Choosing a later chapter of life opens more leaves and flowers. A drop of water on each leaf holds its
 * number for a moment, and the newest leaf carries the name of its Page. Everything is placed with drawing
 * attributes and style rules, so it needs no script.
 */
export function Plant() {
  return (
    <div className="plant" role="img" aria-label="A real potted plant in the sun. It has more leaves and flowers in every later chapter of life, and its newest leaf carries the name of the Page beside it.">
      <div className="sun" />
      <div className="boughs" />
      <div className="table" />
      <svg viewBox={`0 ${round(TOP)} ${round(WIDTH)} ${round(HEIGHT - TOP)}`} aria-hidden="true">
        <defs>
          {LEAVES_BY_CHAPTER.map((count, i) => <mask key={count} id={`shade-${i}`}><image href={SHADES[count]} {...SHADE} /></mask>)}
        </defs>
        {LEAVES_BY_CHAPTER.map((count, i) => <rect key={count} className={`shade only-${i}`} mask={`url(#shade-${i})`} {...SHADE} />)}
        <g className="lit">
          <image href={PLANT[0]} {...at(base)} />
          {grown.map((leaf, i) => <image key={i} className={`grows k${i} since-${since(i)}`} href={PLANT[i + 1]} {...at(leaf.box)} />)}
          {FLOWERS.map((number) => {
            const [x, y] = leaves[number - 1]!.tag;
            return <image key={number} className={`grows k${number - 1} since-${since(number - 1)}`} href={BLOSSOMS[number % BLOSSOMS.length]} x={round(x * WIDTH - FLOWER / 2)} y={round(y * HEIGHT - FLOWER / 2)} width={FLOWER} height={FLOWER} />;
          })}
        </g>
        {LEAVES_BY_CHAPTER.map((count, i) => {
          // The thread of the label runs from the newest leaf up to where the label hangs, and ends behind it.
          const [x, y] = leaves[count - 1]!.tag, low = tops[count]! * HEIGHT - 4;
          return <path key={count} className={`thread only-${i}`} d={`M ${round(x * WIDTH + 2)} ${round(y * HEIGHT - 6)} Q ${round(x * WIDTH + 10)} ${round((y * HEIGHT + low) / 2)} ${round(x * WIDTH + 14)} ${round(low)}`} />;
        })}
        {grown.map(({ tag: [x, y], room }, i) => {
          const wide = round(drop(room));
          return (
            <g key={i} className={`grows since-${since(i)}`} transform={`translate(${round(x * WIDTH)} ${round(y * HEIGHT)})`}>
              <g className={`drop k${i}`}>
                <image href={ROOM.drop} x={-wide / 2} y={-wide / 2} width={wide} height={wide} />
                <text y={8}>{i + 1}</text>
              </g>
            </g>
          );
        })}
      </svg>
      {LEAVES_BY_CHAPTER.map((count, i) => <p key={count} className={`label only-${i}`}><b>{count}</b>{CHAPTERS[i]!.title}</p>)}
    </div>
  );
}
