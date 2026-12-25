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
 * The front of her book, one per chapter. Text on a cover always uses the paired "on" colour.
 * `mark` is the ribbon and the coloured edge of a milestone, chosen to show against the cover.
 * `plain` is for someone who has not chosen a chapter.
 */
export const covers = {
  plain: { cover: "#2C2138", onCover: "#FFFFFF", nightCover: "#3B2C4F", onNightCover: "#F3EFF7", mark: "#FF7F86" },
  first_pages: { cover: "#C9C4FF", onCover: "#2C2138", nightCover: "#45408A", onNightCover: "#F3EFF7", mark: "#FFD6B8" },
  wonder: { cover: "#FFC96B", onCover: "#2C2138", nightCover: "#6B4710", onNightCover: "#F3EFF7", mark: "#8586FF" },
  bloom: { cover: "#72D8C3", onCover: "#2C2138", nightCover: "#1C5A50", onNightCover: "#F3EFF7", mark: "#FF9A82" },
  aura: { cover: "#E79BB0", onCover: "#2C2138", nightCover: "#6E3349", onNightCover: "#F3EFF7", mark: "#A980F8" },
  horizon: { cover: "#FF8A7F", onCover: "#2C2138", nightCover: "#7E312C", onNightCover: "#F3EFF7", mark: "#6657E8" },
  rise: { cover: "#4E4BC8", onCover: "#FFFFFF", nightCover: "#3B388F", onNightCover: "#F3EFF7", mark: "#E77C76" },
  momentum: { cover: "#1D6E6C", onCover: "#FFFFFF", nightCover: "#1B4B4D", onNightCover: "#F3EFF7", mark: "#C9796F" },
  rooted: { cover: "#5B3550", onCover: "#FFFFFF", nightCover: "#5B3550", onNightCover: "#F3EFF7", mark: "#B26F78" },
  flourish: { cover: "#1E5A7D", onCover: "#FFFFFF", nightCover: "#1D4A66", onNightCover: "#F3EFF7", mark: "#D49B76" },
  evergreen: { cover: "#285F52", onCover: "#FFFFFF", nightCover: "#234B44", onNightCover: "#F3EFF7", mark: "#C09A63" },
} as const;

export const spacing = [4, 8, 12, 16, 24, 32, 48] as const;

/** Paper keeps its corners; anything to press is fully round. */
export const radii = {
  paper: 3,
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
