import { mix, room, roomOf, rooms, semantic, stages, type RoomId } from "@herpages/design-tokens";
import { LEAVES_BY_CHAPTER, PLACE } from "./plant";
import { ROOM } from "./plant-pictures";

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const block = (colors: Record<string, string>) => Object.entries(colors).map(([name, value]) => `--${kebab(name)}:${value}`).join(";");
const percent = (part: number) => `${Math.round(part * 1000) / 10}%`;

const chapters = Object.keys(stages) as (keyof typeof stages)[];
/**
 * A room as style variables: its wall, the same wall in the light, the colour of what can be pressed on paper and
 * what paper is tinted with. By night the wall is nearly dark and what can be pressed is light.
 */
const paint = (id: RoomId, dark: boolean) => {
  const { wall, light, action } = roomOf(id, dark);
  return `--wall:${wall};--light:${light};--action:${action};--tint:${mix(action, dark ? semantic.dark.surface : "#FFFFFF", dark ? 0.16 : 0.11)}`;
};
/** Words on a wall are pearl, and what is pressed there is set into the wall a little. */
const seeThrough = (hex: string, part: number) => `${hex}${Math.round(part * 255).toString(16).padStart(2, "0")}`;
const onWall = (dark: boolean) => `--on-wall:${dark ? semantic.dark.text : room.onWall};--set-in:${dark ? seeThrough("#FFFFFF", room.setIn.night) : seeThrough("#000000", room.setIn.day)}`;
/** The whole site takes the colours of the chapter that is chosen beside the plant. */
const chosen = (id: RoomId) => `:root:has(.notebook [value="${id}"]:checked)`;
const inChapters = (rule: (id: RoomId, i: number) => string) => chapters.map((id, i) => `${chosen(id)}{${rule(id, i)}}`).join("");
/** Each chapter's pill carries a dot of its own colour. */
const dots = (dark: boolean) => chapters.map((id) => `[data-dot="${id}"]{--dot:${dark ? rooms[id].nightAction : rooms[id].light}}`).join("");

/** What is not there yet in an earlier chapter of life has not opened, and each chapter shows its own Page, shade and label. */
const growth = chapters.map((id, i) => {
  const later = LEAVES_BY_CHAPTER.map((_, since) => since).filter((since) => since > i).map((since) => `${chosen(id)} .since-${since}`);
  return `${later.length > 0 ? `${later.join(",")}{scale:0;opacity:0}` : ""}${chosen(id)} .only-${i}{visibility:visible}${chosen(id)} .leaf[data-chapter="${id}"]{visibility:visible;display:flex}`;
}).join("");

/** The label of the newest leaf hangs just above the plant, on the side its leaf is on. */
const labels = PLACE.newest.map(({ x, top }, i) => `.label.only-${i}{bottom:calc(${percent(1 - top)} + 0.5rem);${x > 0.6 ? `right:calc(${percent(1 - x)} - 4.2rem)` : `left:calc(${percent(x)} - 1.6rem)`}}`).join("");

/**
 * Leaves open and drops form one after another, in the order she grew them. Naming the film after the chapter
 * makes it play again whenever another time of life is chosen.
 */
const order = LEAVES_BY_CHAPTER.at(-1)!;
const film = [
  Array.from({ length: order }, (_, k) => `.k${k}{--k:${k}}`).join(""),
  "@media (prefers-reduced-motion:no-preference){",
  chapters.map((id, i) => `@keyframes form${i}{from{opacity:0;scale:0}60%{opacity:1;scale:1.14}to{opacity:1;scale:1}}@keyframes dry${i}{from{opacity:1}to{opacity:0}}@keyframes hang${i}{from{opacity:0;translate:0 -6px}}${chosen(id)} .drop{animation-name:form${i},dry${i}}${chosen(id)} :is(.label,.thread){animation-name:hang${i}}`).join(""),
  "}",
].join("");

/** The shared tokens as style variables, so the website and the phone cannot drift apart, and what places the room around the plant. */
export const tokenCss = [
  `:root{color-scheme:light dark;${block(semantic.light)};${onWall(false)};${paint("plain", false)}}`,
  inChapters((id, i) => `${paint(id, false)};--count:${LEAVES_BY_CHAPTER[i]}`),
  dots(false),
  `@media (prefers-color-scheme:dark){:root{${block(semantic.dark)};${onWall(true)};${paint("plain", true)}}${inChapters((id) => paint(id, true))}${dots(true)}}`,
  growth,
  `.plant{--line:${percent(PLACE.line)};--shape:${Math.round(PLACE.shape * 1000) / 1000}}.sun{-webkit-mask-image:url(${ROOM.patch});mask-image:url(${ROOM.patch})}.boughs{-webkit-mask-image:url(${ROOM.leaves});mask-image:url(${ROOM.leaves})}`,
  labels,
  film,
].join("\n");
