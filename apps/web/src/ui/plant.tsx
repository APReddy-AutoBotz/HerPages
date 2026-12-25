import { mostLeaves, plantShape } from "@herpages/plant";
import { BLOSSOMS, KIND, PLANT } from "./plant-pictures";

/** How many leaves the plant has by each chapter of life. The last one is the leaf of the Page beside it. */
export const LEAVES_BY_CHAPTER = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20] as const;
/** Milestones, which have a flower. */
const FLOWERS = [4, 7, 12, 15, 20];

const { shape, base, leaves, tops } = plantShape(KIND);
const HEIGHT = 720, WIDTH = HEIGHT * shape, TOP = Math.max(0, tops.at(-1)! * HEIGHT - 24), FLOWER = 104, TAG = 19;
const round = (value: number) => Math.round(value * 10) / 10;
const at = ([x, y, w, h]: readonly [number, number, number, number]) => ({ x: round(x * WIDTH), y: round(y * HEIGHT), width: round(w * WIDTH), height: round(h * HEIGHT) });
const grown = leaves.slice(0, Math.min(mostLeaves(KIND), LEAVES_BY_CHAPTER.at(-1)!));
/** The first chapter in which a leaf is there. */
const since = (index: number) => LEAVES_BY_CHAPTER.findIndex((count) => index < count);

function Tag({ index, name }: { index: number; name: string }) {
  const [x, y] = leaves[index]!.tag;
  return (
    <g className={`tag ${name}`} transform={`translate(${round(x * WIDTH)} ${round(y * HEIGHT)})`}>
      <circle r={TAG} />
      <text y={8}>{index + 1}</text>
    </g>
  );
}

/**
 * The plant that grows with her: photographs of a scanned real one, one for each leaf. Choosing a
 * later chapter of life opens more leaves and flowers. Everything is placed with drawing
 * attributes and style rules, so it needs no script.
 */
export function Plant() {
  return (
    <div className="plant" role="img" aria-label="A real potted plant with numbered leaves. It has more leaves and flowers in every later chapter of life.">
      <svg viewBox={`0 ${round(TOP)} ${round(WIDTH)} ${round(HEIGHT - TOP)}`} aria-hidden="true">
        <image href={PLANT[0]} {...at(base)} />
        {grown.map((leaf, i) => <image key={i} className={`grows since-${since(i)}`} href={PLANT[i + 1]} {...at(leaf.box)} />)}
        {FLOWERS.map((number) => {
          const [x, y] = leaves[number - 1]!.tag;
          return <image key={number} className={`grows since-${since(number - 1)}`} href={BLOSSOMS[number % BLOSSOMS.length]} x={round(x * WIDTH - FLOWER / 2)} y={round(y * HEIGHT - FLOWER / 2)} width={FLOWER} height={FLOWER} />;
        })}
        {grown.map((_, i) => <Tag key={i} index={i} name={`grows since-${since(i)}`} />)}
        {LEAVES_BY_CHAPTER.map((count, i) => <Tag key={count} index={count - 1} name={`newest only-${i}`} />)}
      </svg>
    </div>
  );
}
