import Svg, { Circle, Path } from "react-native-svg";

const PATHS = {
  today: "M4 5h12l4 4v11H4z M8 11h8 M8 15h5",
  pages: "M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z M17 7h2v13H9",
  you: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c1-5 5-6 8-6s7 1 8 6",
  help: "M4 12a8 8 0 0 1 16 0v5 M4 13v4h3v-5H4 M20 13v4h-3v-5h3 M20 17c0 3-3 4-6 4",
  search: "M16 16l5 5 M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z",
  plus: "M12 5v14 M5 12h14",
  back: "M15 5l-7 7 7 7",
  forward: "M9 5l7 7-7 7",
  check: "M5 12l5 5 9-11",
  device: "M7 3h10v18H7z M11 18h2",
  alert: "M12 4l9 16H3z M12 10v4 M12 17v.5",
  lock: "M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3",
  phone: "M6 3h4l2 5-2.5 2a12 12 0 0 0 5 5L17 12l4 2v4c0 2-2 3-4 3C9 20 4 13 3 6c0-2 1-3 3-3z",
  ribbon: "M7 3h10v18l-5-4-5 4z",
  close: "M6 6l12 12 M18 6L6 18",
} as const;

export type IconName = keyof typeof PATHS | "discover";

/** Always beside a text label, so it is hidden from screen readers. */
export function Icon({ name, color, size = 24, filled = false }: { name: IconName; color: string; size?: number; filled?: boolean }) {
  const line = { stroke: color, strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", fill: filled ? color : "none" } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {name === "discover" ? (
        <>
          <Circle cx={12} cy={12} r={9} {...line} />
          <Path d="M15.5 8.5l-2 5-5 2 2-5z" {...line} />
        </>
      ) : (
        <Path d={PATHS[name]} {...line} />
      )}
    </Svg>
  );
}
