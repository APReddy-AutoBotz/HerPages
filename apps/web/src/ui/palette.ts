import { semantic, stages } from "@herpages/design-tokens";

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const block = (colors: Record<string, string>) => Object.entries(colors).map(([name, value]) => `--${kebab(name)}:${value}`).join(";");

/** The shared tokens as CSS variables, so the website and the phone cannot drift apart. */
export const tokenCss = [
  `:root{color-scheme:light dark;${block(semantic.light)}}`,
  `@media (prefers-color-scheme:dark){:root{${block(semantic.dark)}}}`,
  ...Object.entries(stages).map(([id, s]) => `[data-chapter="${id}"]{--one:${s.accent1};--two:${s.accent2};--warm:${s.warm}}`),
].join("\n");
