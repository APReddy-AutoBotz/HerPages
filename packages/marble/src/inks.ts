import { covers } from "@herpages/design-tokens";

export type MarbleChapter = keyof typeof covers;

/** The ways ink has been pulled into patterns on book papers for four hundred years. The numbers are read by the shader. */
const RINGS = 0, TO_AND_FRO = 1, PEACOCK = 2, FEATHER = 3, WAVES = 4, CHEVRON = 5, NONPAREIL = 6, AGATE = 7;

/** For each chapter one pattern and six inks: four that make the ground, one bright accent, and the thin line between them. */
export const marbling: Record<MarbleChapter, { pattern: number; seed: number; inks: readonly [string, string, string, string, string, string] }> = {
  plain: { pattern: AGATE, seed: 1, inks: ["#2C2138", "#4A3570", "#806BF2", "#1D1528", "#FF7F86", "#F2C879"] },
  first_pages: { pattern: RINGS, seed: 2, inks: ["#C9C4FF", "#A9E4DC", "#FFF6EA", "#FFD6B8", "#B7AEFF", "#FFFFFF"] },
  wonder: { pattern: TO_AND_FRO, seed: 3, inks: ["#FFC96B", "#FFE2A6", "#89E5CA", "#FFB03B", "#8586FF", "#FFF8E6"] },
  bloom: { pattern: PEACOCK, seed: 4, inks: ["#72D8C3", "#BFF0E4", "#A997FF", "#43C2AA", "#FF9A82", "#FFFFFF"] },
  aura: { pattern: FEATHER, seed: 5, inks: ["#E79BB0", "#F6CBD6", "#A980F8", "#DB7E99", "#A8D8EA", "#FFF4F7"] },
  horizon: { pattern: WAVES, seed: 6, inks: ["#FF8A7F", "#FFC2A6", "#6657E8", "#FF6F63", "#19B6A5", "#FFF1E6"] },
  rise: { pattern: CHEVRON, seed: 7, inks: ["#4E4BC8", "#6F6CF0", "#27A99A", "#3633A0", "#E77C76", "#C9D0FF"] },
  momentum: { pattern: NONPAREIL, seed: 8, inks: ["#1D6E6C", "#2E9C95", "#8B6C9E", "#12504F", "#E3A25F", "#BFEDE2"] },
  rooted: { pattern: AGATE, seed: 9, inks: ["#5B3550", "#86506F", "#81977D", "#40233A", "#D78B7E", "#F0CFA8"] },
  flourish: { pattern: PEACOCK, seed: 10, inks: ["#1E5A7D", "#3C8DB4", "#9A80B8", "#123F5A", "#E9AE7E", "#D6EDF6"] },
  evergreen: { pattern: RINGS, seed: 11, inks: ["#285F52", "#4C917C", "#C09A63", "#173F36", "#B29BC7", "#E9DDB8"] },
};

/** How much of the plain cover colour the shader melts into the ink under glass. */
export const GLASS_IN_INK = 0.4;
/** Words need 4.5 to 1; what is behind them also moves, so they get more. Glass clearer than the second number would look unfinished. */
const READABLE = 5.2, CLEAREST = 0.62;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function mix(from: string, to: string, amount: number): string {
  const b = channels(to);
  return `#${channels(from).map((a, i) => Math.round(a + (b[i]! - a) * amount).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

const NIGHT = "#17141F";

/** At night the same inks are seen by lamplight. */
export function inksOf(chapter: MarbleChapter, night: boolean): readonly string[] {
  const { inks } = marbling[chapter];
  return night ? inks.map((ink) => mix(ink, NIGHT, 0.42)) : inks;
}

const light = (hex: string) => {
  const [r, g, b] = channels(hex).map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};

export function contrast(a: string, b: string): number {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

/** The inks that can lie under words. Moving ink loses its thin lines under glass; a still picture keeps them. */
export const underGlass = (chapter: MarbleChapter, night: boolean, moving: boolean) => inksOf(chapter, night).slice(0, moving ? 5 : 6);

/**
 * How thick the sheet of cover colour over the ink has to be: as clear as this
 * chapter's inks allow while every word on it can still be read.
 */
export function glassOver(chapter: MarbleChapter, night: boolean, moving: boolean): number {
  const { cover, onCover, nightCover, onNightCover } = covers[chapter];
  const [fill, words] = night ? [nightCover, onNightCover] : [cover, onCover];
  const inks = underGlass(chapter, night, moving);
  let cloth = CLEAREST;
  while (cloth < 1 && inks.some((ink) => contrast(words, mix(ink, fill, cloth)) < READABLE)) cloth += 0.01;
  return moving ? 1 - (1 - cloth) / (1 - GLASS_IN_INK) : cloth;
}
