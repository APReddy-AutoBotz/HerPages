import { covers, semantic, stages } from "@herpages/design-tokens";
import { glassOver } from "@herpages/marble";

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const block = (colors: Record<string, string>) => Object.entries(colors).map(([name, value]) => `--${kebab(name)}:${value}`).join(";");

type CoverId = keyof typeof covers;
const kebabId = (id: CoverId) => id.replaceAll("_", "-");
const chapters = Object.keys(stages) as (keyof typeof stages)[];
/** Glass over a chapter's paper: how much of the cover colour lies on it, while the ink moves and while it is a still picture. */
const glass = (id: CoverId, dark: boolean) => `--glass:${(glassOver(id, dark, true) * 100).toFixed(1)}%;--glass-still:${(glassOver(id, dark, false) * 100).toFixed(1)}%`;
const day = (id: CoverId) => `--cover:${covers[id].cover};--on-cover:${covers[id].onCover};--mark:${covers[id].mark};--paper:var(--paper-${kebabId(id)});${glass(id, false)}`;
const night = (id: CoverId) => `--cover:${covers[id].nightCover};--on-cover:${covers[id].onNightCover};--mark:${covers[id].mark};--paper:var(--paper-${kebabId(id)});${glass(id, true)}`;
/** Whatever is on screen takes the colours of the chapter that is open in the notebook. */
const opened = (id: CoverId) => `body:has(.notebook [value="${id}"]:checked)`;
const inChapters = (paint: (id: CoverId) => string) => chapters.map((id) => `${opened(id)},[data-chapter="${id}"]{${paint(id)}}`).join("");

/** The edges of a whole life: ten chapters, each marbled in its own paper, in the same order as the app's first screen. */
const edges = chapters.map((id, i) => `var(--edge-${kebabId(id)}) 0 ${((i * 100) / (chapters.length - 1)).toFixed(2)}%/420px ${100 / chapters.length}% repeat-x`).join(",");
/** The shared tokens as CSS variables, so the website and the phone cannot drift apart. */
export const tokenCss = [
  `:root{color-scheme:light dark;${block(semantic.light)};${day("plain")};--life-edges:${edges}}`,
  inChapters(day),
  chapters.map((id) => `${opened(id)} .leaf[data-chapter="${id}"]{visibility:visible}`).join(""),
  `@media (prefers-color-scheme:dark){:root{${block(semantic.dark)};${night("plain")}}${inChapters(night)}}`,
].join("\n");
