export const brand = {
  name: "HerPages",
  tagline: "An app that grows with her.",
  midnightPlum: "#2C2138",
  auroraViolet: "#806BF2",
  coralGlow: "#FF7F86",
  pearl: "#FAF8FC",
  graphite: "#45414B",
} as const;

export const semantic = {
  light: {
    background: "#FAF8FC",
    surface: "#FFFFFF",
    text: "#2C2138",
    mutedText: "#45414B",
    action: "#2C2138",
    onAction: "#FFFFFF",
    border: "#817887",
    success: "#13745A",
    successSurface: "#E9F7EF",
    warning: "#815900",
    warningSurface: "#FFF4D5",
    danger: "#B4233B",
    dangerSurface: "#FFF0F2",
    focus: "#6852C7",
  },
  dark: {
    background: "#17141F",
    surface: "#24202D",
    text: "#F3EFF7",
    mutedText: "#D6CFDF",
    action: "#F3EFF7",
    onAction: "#2C2138",
    border: "#968AA1",
    success: "#83D8B5",
    successSurface: "#17352B",
    warning: "#F0CC79",
    warningSurface: "#3A2E12",
    danger: "#FFB1BB",
    dangerSurface: "#41202A",
    focus: "#B59BFF",
  },
} as const;

export const stages = {
  first_pages: { accent1: "#C9C4FF", accent2: "#A9E4DC", warm: "#FFD6B8", surface: "#FFFCF7" },
  wonder: { accent1: "#8586FF", accent2: "#89E5CA", warm: "#FFC96B", surface: "#F9FAFF" },
  bloom: { accent1: "#A997FF", accent2: "#72D8C3", warm: "#FF9A82", surface: "#FBFAFE" },
  aura: { accent1: "#A980F8", accent2: "#A8D8EA", warm: "#D9869E", surface: "#FBF9FD" },
  horizon: { accent1: "#6657E8", accent2: "#19B6A5", warm: "#FF766D", surface: "#FAF8FC" },
  rise: { accent1: "#4E4BC8", accent2: "#27A99A", warm: "#E77C76", surface: "#FAF8F4" },
  momentum: { accent1: "#267F7D", accent2: "#8B6C9E", warm: "#C9796F", surface: "#FAF7F2" },
  rooted: { accent1: "#4B324B", accent2: "#81977D", warm: "#B26F78", surface: "#F7F3EC" },
  flourish: { accent1: "#245D70", accent2: "#9A80B8", warm: "#D49B76", surface: "#FBF8F2" },
  evergreen: { accent1: "#285F52", accent2: "#B29BC7", warm: "#C09A63", surface: "#FAF8F1" },
} as const;

/**
 * What a chapter changes: the sky at the top of a screen, which melts into the page, the
 * colour of what can be pressed. Its pot and flowers are in packages/plant. Words on a sky are always
 * in the ordinary text colour. `plain` is for someone who has not chosen a chapter.
 */
export const skies = {
  plain: { sky: "#E8E3FE", action: "#5443B4", nightSky: "#3A3060", nightAction: "#CFC4FF" },
  first_pages: { sky: "#FFE6D5", action: "#6A4FB3", nightSky: "#4B3563", nightAction: "#FFCFAE" },
  wonder: { sky: "#FFEBC2", action: "#4B4DC4", nightSky: "#4B3814", nightAction: "#FFD58A" },
  bloom: { sky: "#C9F1E7", action: "#0F6B5C", nightSky: "#19463F", nightAction: "#8FE0CF" },
  aura: { sky: "#FBDDE6", action: "#97385A", nightSky: "#5E2F42", nightAction: "#F6B9CB" },
  horizon: { sky: "#FFE0DA", action: "#5546CF", nightSky: "#64302D", nightAction: "#C6BEFF" },
  rise: { sky: "#DEE3FF", action: "#4340BD", nightSky: "#2F2F73", nightAction: "#BFC4FF" },
  momentum: { sky: "#CDECE9", action: "#1D6E6C", nightSky: "#1A4345", nightAction: "#95D8D4" },
  rooted: { sky: "#F3E5F0", action: "#6B3A5E", nightSky: "#4F2F47", nightAction: "#E8BBD8" },
  flourish: { sky: "#D2E9F5", action: "#1E5A7D", nightSky: "#1D4660", nightAction: "#A8D4ED" },
  evergreen: { sky: "#D9ECDC", action: "#285F52", nightSky: "#20433D", nightAction: "#AADABD" },
} as const;

/** The stem of the plant that grows with her, from its shaded side to its light one. Leaves, flowers and pots are pictures in packages/plant. */
export const stem = { deep: "#2C6B3C", side: "#4F9A4E", light: "#A8D98A" } as const;

/** `part` of the first colour, the rest of the second. */
export function mix(one: string, other: string, part: number): string {
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(at(one, i) * part + at(other, i) * (1 - part)).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

export const spacing = [4, 8, 12, 16, 24, 32, 48] as const;

/** One card holds one thing. Anything to press is fully round. */
export const radii = {
  card: 24,
  field: 16,
  control: 999,
} as const;

export const typography = {
  /** The app's own voice. */
  app: "Anek Latin",
  /** Her name, her Pages and the space she writes in. */
  hers: "Tiro Telugu",
  body: 17,
  lineHeight: 26,
  captionMinimum: 14,
  textScaling: true,
} as const;
