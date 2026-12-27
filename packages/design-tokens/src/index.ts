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

/** What the room is made of besides its wall. */
export const room = {
  /** Words and anything to press on a wall or on glass. */
  onWall: "#FAF8FC",
  /** How much of the wall's own colour a pane of glass has. The rest is what lies behind it, blurred. */
  glass: 0.62,
  /** The glass of the tab bar is light, so that pages can pass under it in any colour. */
  barGlass: 0.82,
  /** The table the plant stands on is the wall with a little less light. */
  table: 0.9,
  /** What is pressed on a wall or on glass is set into it: this much black by day, this much white by night. */
  setIn: { day: 0.18, night: 0.1 },
  /** At night a wall keeps this much of its colour and the rest is `night`. The moon on it keeps this much of the day's light. */
  night: "#0D0B14",
  nightWall: 0.42,
  nightLight: 0.3,
} as const;

/**
 * Her room. Every chapter paints its wall in a deep colour of its own, and the sun falls on it through a window.
 * `wall` carries pearl words, and on paper it is the colour of what can be pressed. `light` is the same wall where
 * the sun reaches it, so no word ever stands on it alone. At night the wall is nearly dark, the window lets in the
 * moon, and what can be pressed is light (`nightAction`). `plain` is for someone who has not chosen a chapter.
 */
const paint = (wall: string, light: string, nightAction: string) => {
  const nightWall = mix(wall, room.night, room.nightWall);
  return { wall, light, nightWall, nightLight: mix(light, nightWall, room.nightLight), nightAction };
};
export const rooms = {
  plain: paint("#5B3F8F", "#A283E6", "#CFC4FF"),
  first_pages: paint("#9C5536", "#EBA57E", "#FFCFAE"),
  wonder: paint("#935E0A", "#EDB84A", "#FFD58A"),
  bloom: paint("#1A7848", "#6CCB8E", "#8FE0CF"),
  aura: paint("#B0355A", "#F79AB0", "#F6B9CB"),
  horizon: paint("#B73E27", "#F78E6F", "#FFC3B5"),
  rise: paint("#4245B8", "#959CF5", "#BFC4FF"),
  momentum: paint("#0F716B", "#4CC4B6", "#95D8D4"),
  rooted: paint("#74325F", "#C375A8", "#E8BBD8"),
  flourish: paint("#1D5C88", "#63ABDC", "#A8D4ED"),
  evergreen: paint("#4F6B2E", "#A5C37A", "#C3DDA0"),
} as const;

export type RoomId = keyof typeof rooms;

/** One chapter's room by day or by night: its wall, the same wall in the light, and the colour of what can be pressed on paper. */
export function roomOf(id: RoomId | null, dark: boolean) {
  const { wall, light, nightWall, nightLight, nightAction } = rooms[id ?? "plain"];
  return dark ? { wall: nightWall, light: nightLight, action: nightAction } : { wall, light, action: wall };
}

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
