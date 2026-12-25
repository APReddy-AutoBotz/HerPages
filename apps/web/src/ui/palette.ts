import { mix, semantic, skies, stages, stem } from "@herpages/design-tokens";
import { flowerCss, LEAVES_BY_CHAPTER } from "./plant";
import { FLOWERS, POTS } from "./plant-pictures";

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const block = (colors: Record<string, string>) => Object.entries(colors).map(([name, value]) => `--${kebab(name)}:${value}`).join(";");

type SkyId = keyof typeof skies;
const chapters = Object.keys(stages) as (keyof typeof stages)[];
const paint = (sky: string, action: string, surface: string, part: number) => `--sky:${sky};--action:${action};--tint:${mix(action, surface, part)}`;
const day = (id: SkyId) => paint(skies[id].sky, skies[id].action, "#FFFFFF", 0.11);
const night = (id: SkyId) => paint(skies[id].nightSky, skies[id].nightAction, semantic.dark.surface, 0.16);
const pictures = (id: SkyId) => `--pot:url("${POTS[id]}");--flower:url("${FLOWERS[id]}")`;
/** The whole page takes the colours of the chapter that is chosen beside the plant. */
const chosen = (id: SkyId) => `body:has(.notebook [value="${id}"]:checked)`;
const inChapters = (colors: (id: SkyId) => string) => chapters.map((id) => `${chosen(id)}{${colors(id)}}`).join("");
/** What is not there yet in an earlier chapter of life has not opened. */
const growth = chapters.map((id, i) => {
  const later = LEAVES_BY_CHAPTER.map((_, since) => since).filter((since) => since > i).map((since) => `${chosen(id)} .since-${since}`);
  return `${later.length > 0 ? `${later.join(",")}{scale:0;opacity:0}` : ""}${chosen(id)} .only-${i}{visibility:visible}`;
}).join("");

/** The shared tokens as CSS variables, so the website and the phone cannot drift apart. */
export const tokenCss = [
  `:root{color-scheme:light dark;${block(semantic.light)}}body{${day("plain")};${pictures("plain")}}`,
  inChapters((id) => `${day(id)};${pictures(id)}`),
  chapters.map((id) => `[data-dot="${id}"]{--dot:${skies[id].action}}${chosen(id)} .leaf[data-chapter="${id}"]{visibility:visible}`).join(""),
  `.stems .deep{stroke:${stem.deep}}.stems .side{stroke:${stem.side}}.stems .light{stroke:${stem.light}}`,
  flowerCss,
  growth,
  `@media (prefers-color-scheme:dark){:root{${block(semantic.dark)}}body{${night("plain")}}${inChapters(night)}${chapters.map((id) => `[data-dot="${id}"]{--dot:${skies[id].nightAction}}`).join("")}}`,
].join("\n");
