/** A drop of ink, in points from the top left of the cover. */
export interface MarbleDrop {
  /** Keeps its place while others come and go. Never shown and never stored. */
  id: string;
  x: number;
  y: number;
  radius: number;
  ink: number;
  bright: boolean;
}

/** More than this and the paper is all spots. Older Pages have long since become the pattern. */
export const MOST_DROPS = 12;

const part = (value: number) => value - Math.floor(value);

/** Four across and three down, taken in an order that keeps neighbours in time apart on the paper. */
const PLACES = [6, 1, 8, 3, 9, 4, 2, 11, 0, 7, 10, 5];

/**
 * Where each Page fell. Only its number in the book decides, so the same book always
 * has the same cover and nothing about the words can be read from it. A thirteenth
 * drop falls where the first one was, which by then has become part of the pattern.
 */
export function pageDrops(pages: readonly { id: string; isMilestone: boolean }[], total: number, width: number, height: number): MarbleDrop[] {
  const latest = pages.slice(-MOST_DROPS);
  return latest.map((page, i) => {
    const number = total - latest.length + i + 1;
    const place = PLACES[number % MOST_DROPS]!, row = Math.floor(place / 4), column = place % 4;
    const a = part(number * 0.7548776662), b = part(number * 0.5698402910);
    return {
      id: page.id,
      x: (width * (column + (row % 2 ? 0.62 : 0.2) + 0.36 * a)) / 4.2,
      y: (height * (row + 0.3 + 0.4 * b)) / 3,
      radius: page.isMilestone ? 23 + 7 * a : 11 + 8 * b,
      ink: page.isMilestone ? 4 : number % 4,
      bright: page.isMilestone,
    };
  });
}
