import { covers, semantic, stages } from "@herpages/design-tokens";

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const block = (colors: Record<string, string>) => Object.entries(colors).map(([name, value]) => `--${kebab(name)}:${value}`).join(";");

type CoverId = keyof typeof covers;
const chapters = Object.keys(stages) as (keyof typeof stages)[];
const day = (id: CoverId) => `--cover:${covers[id].cover};--on-cover:${covers[id].onCover};--mark:${covers[id].mark}`;
const night = (id: CoverId) => `--cover:${covers[id].nightCover};--on-cover:${covers[id].onNightCover};--mark:${covers[id].mark}`;
/** Whatever is on screen takes the colours of the chapter that is open in the notebook. */
const opened = (id: CoverId) => `body:has(.notebook [value="${id}"]:checked)`;
const inChapters = (paint: (id: CoverId) => string) => chapters.map((id) => `${opened(id)},[data-chapter="${id}"]{${paint(id)}}`).join("");

/** The painted edges of a whole life: the same ten chapters, in the same order, as the app's first screen. */
const bands = (paints: string[]) => `linear-gradient(${paints.map((paint, i) => `${paint} ${(i * 100) / paints.length}% ${((i + 1) * 100) / paints.length}%`).join(",")})`;
const strips = chapters.flatMap((id) => [covers[id].cover, stages[id].accent2, covers[id].cover, stages[id].warm, stages[id].accent1]);
/** The shared tokens as CSS variables, so the website and the phone cannot drift apart. */
export const tokenCss = [
  `:root{color-scheme:light dark;${block(semantic.light)};${day("plain")};--life-edges:${bands(strips)};--life-bands:${bands(chapters.map((id) => covers[id].cover))}}`,
  inChapters(day),
  chapters.map((id) => `${opened(id)} .leaf[data-chapter="${id}"]{visibility:visible}`).join(""),
  `@media (prefers-color-scheme:dark){:root{${block(semantic.dark)};${night("plain")}}${inChapters(night)}}`,
].join("\n");
