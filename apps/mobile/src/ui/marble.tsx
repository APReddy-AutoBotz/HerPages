import { glassOver, pageDrops, type Marble, type MarbleGlass } from "@herpages/marble";
import { useIsFocused } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Image, StyleSheet, View, type GestureResponderEvent, type ImageSourcePropType, type StyleProp, type ViewStyle } from "react-native";
import { useTheme, type ChapterId } from "@/theme/theme";
import type { SheetMark } from "./book";
import { MarbleCanvas } from "./marble-canvas";

/** Still pictures of the same papers, drawn by the same shader: seen before the first frame and wherever a device cannot paint. */
const STILLS: Record<ChapterId | "plain", ImageSourcePropType> = {
  plain: require("../../assets/marble/plain.webp"),
  first_pages: require("../../assets/marble/first_pages.webp"),
  wonder: require("../../assets/marble/wonder.webp"),
  bloom: require("../../assets/marble/bloom.webp"),
  aura: require("../../assets/marble/aura.webp"),
  horizon: require("../../assets/marble/horizon.webp"),
  rise: require("../../assets/marble/rise.webp"),
  momentum: require("../../assets/marble/momentum.webp"),
  rooted: require("../../assets/marble/rooted.webp"),
  flourish: require("../../assets/marble/flourish.webp"),
  evergreen: require("../../assets/marble/evergreen.webp"),
};
/** And small ones, for a list of covers or the edge of a page. */
const SCRAPS: Record<ChapterId | "plain", ImageSourcePropType> = {
  plain: require("../../assets/marble/small/plain.webp"),
  first_pages: require("../../assets/marble/small/first_pages.webp"),
  wonder: require("../../assets/marble/small/wonder.webp"),
  bloom: require("../../assets/marble/small/bloom.webp"),
  aura: require("../../assets/marble/small/aura.webp"),
  horizon: require("../../assets/marble/small/horizon.webp"),
  rise: require("../../assets/marble/small/rise.webp"),
  momentum: require("../../assets/marble/small/momentum.webp"),
  rooted: require("../../assets/marble/small/rooted.webp"),
  flourish: require("../../assets/marble/small/flourish.webp"),
  evergreen: require("../../assets/marble/small/evergreen.webp"),
};
/** The still pictures show this many points of paper. */
const STILL_SIZE = 430;

export const seeThrough = (hex: string, part: number) => `${hex}${Math.round(part * 255).toString(16).padStart(2, "0")}`;

/** A piece of a chapter's paper that does not move. */
export function StillMarble({ chapter }: { chapter: ChapterId | null }) {
  const { cover } = useTheme();
  return (
    <View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden", backgroundColor: cover.fill }]}>
      <Image source={STILLS[chapter ?? "plain"]} style={{ position: "absolute", top: 0, left: 0, minWidth: "100%", minHeight: "100%", width: STILL_SIZE, height: STILL_SIZE }} resizeMode="cover" />
      <Lamplight />
    </View>
  );
}

export function MarbleScrap({ chapter }: { chapter: ChapterId | null }) {
  return (
    <View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      <Image source={SCRAPS[chapter ?? "plain"]} style={StyleSheet.absoluteFill} resizeMode="cover" />
      <Lamplight />
    </View>
  );
}

/** At night the inks are dimmed by as much as the moving ones are. */
const Lamplight = () => (useTheme().dark ? <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(23,20,31,0.42)" }]} /> : null);

interface Panes {
  put: (id: object, pane: MarbleGlass | null) => void;
  /** Changes when the cover does, so panes measure themselves again. */
  size: string;
  live: boolean;
  frame: React.RefObject<View | null>;
}
const PanesContext = createContext<Panes | null>(null);

/**
 * Glass over the ink. The shader bends and melts what is under it, and a sheet of the
 * cover's own colour lies on top, thick enough that words can always be read
 * (proved for every ink in packages/marble).
 */
export function Glass({ children, radius = 26, style }: { children: ReactNode; radius?: number; style?: StyleProp<ViewStyle> }) {
  const { cover, chapterId, dark } = useTheme();
  const panes = useContext(PanesContext);
  const ref = useRef<View>(null);
  const [id] = useState(() => ({}));
  const put = panes?.put, frame = panes?.frame;
  const measure = useCallback(() => {
    if (!frame?.current || !put) return;
    ref.current?.measureLayout(frame.current, (x, y, width, height) => put(id, { x, y, width, height, radius }), () => {});
  }, [frame, put, id, radius]);
  useEffect(measure, [measure, panes?.size]);
  useEffect(() => () => put?.(id, null), [put, id]);
  const thick = useMemo(() => glassOver(chapterId ?? "plain", dark, panes?.live ?? false), [chapterId, dark, panes?.live]);
  return (
    <View ref={ref} onLayout={measure} style={[{ borderRadius: radius, backgroundColor: seeThrough(cover.fill, thick), borderWidth: 1, borderColor: panes?.live ? "transparent" : "rgba(255,255,255,0.45)" }, style]}>
      {children}
    </View>
  );
}

const NO_PAGES: readonly SheetMark[] = [];

/**
 * The front of her book, in marbled paper. Every Page she writes falls onto it as a drop
 * of ink and the pattern makes room, so no two books end up alike. The ink drifts for a
 * few seconds and comes to rest; a finger drawn across it combs it.
 */
export function MarbledCover({ pages = NO_PAGES, total = 0, space, above = 0, play = false, children, style }: {
  /** Oldest first. */
  pages?: readonly SheetMark[];
  total?: number;
  /** Height of the open ink where drops may fall. */
  space: number;
  above?: number;
  /** Lets a tap drop ink, on covers that are not yet anybody's book. */
  play?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { chapterId, dark, reduceMotion } = useTheme();
  const focused = useIsFocused();
  const frame = useRef<View>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [marble, setMarble] = useState<Marble | null>(null);
  const [awake, setAwake] = useState(true);
  const panes = useRef(new Map<object, MarbleGlass>());
  const beat = useRef<{ kick: () => void }>({ kick: () => {} });
  const touch = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const played = useRef<{ id: string; x: number; y: number; radius: number; ink: number; bright: boolean }[]>([]);

  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => setAwake(state === "active"));
    return () => listener.remove();
  }, []);

  // One loop: it asks for the next picture only while something moves.
  useEffect(() => {
    if (!marble || !focused || !awake) return;
    let asked = 0, drawn = 0, more = true;
    const tick = (now: number) => {
      asked = 0;
      if (now - drawn >= 30) {
        drawn = now;
        more = marble.draw(now);
      }
      if (more) asked = requestAnimationFrame(tick);
    };
    const kick = () => {
      more = true;
      if (!asked) asked = requestAnimationFrame(tick);
    };
    beat.current.kick = kick;
    marble.stir();
    kick();
    return () => {
      if (asked) cancelAnimationFrame(asked);
      beat.current.kick = () => {};
    };
  }, [marble, focused, awake]);

  const changed = useCallback((change: (marble: Marble) => void) => {
    if (!marble) return;
    change(marble);
    beat.current.kick();
  }, [marble]);

  useEffect(() => changed((m) => m.still(reduceMotion)), [changed, reduceMotion]);
  useEffect(() => changed((m) => m.resize(box.width, box.height)), [changed, box]);
  useEffect(() => changed((m) => m.paper(chapterId ?? "plain", dark, touch.current ?? { x: box.width / 2, y: box.height })), [changed, chapterId, dark, box]);
  const fallen = useMemo(() => pageDrops(pages, total, box.width, space).map((drop) => ({ ...drop, y: drop.y + above })), [pages, total, box.width, space, above]);
  // A Page is written on another screen. Its drop waits until she is back to see it fall.
  useEffect(() => {
    if (focused && box.width > 0) changed((m) => m.drops([...fallen, ...played.current]));
  }, [changed, fallen, focused, box.width]);

  const put = useCallback((id: object, pane: MarbleGlass | null) => {
    if (pane) panes.current.set(id, pane);
    else panes.current.delete(id);
    changed((m) => m.glass([...panes.current.values()]));
  }, [changed]);
  useEffect(() => changed((m) => m.glass([...panes.current.values()])), [changed]);
  const live = marble !== null;
  const size = `${box.width}x${box.height}`;
  const context = useMemo(() => ({ put, size, live, frame }), [put, size, live]);

  const follow = (x: number, y: number) => {
    const from = touch.current;
    if (from && Math.hypot(x - from.x, y - from.y) < 14) return;
    if (from) changed((m) => m.comb(from, { x, y }));
    touch.current = { x, y, moved: from !== null };
  };
  const at = ({ nativeEvent }: GestureResponderEvent, use: (x: number, y: number) => void) => {
    // A browser says where only in its list of touches; a phone says it on the event itself.
    const { pageX, pageY } = nativeEvent.changedTouches?.[0] ?? nativeEvent;
    frame.current?.measure((_x, _y, _w, _h, left, top) => use(pageX - left, pageY - top));
  };
  const drop = (x: number, y: number) => {
    if (!play || touch.current?.moved) return;
    const number = played.current.length;
    played.current = [...played.current, { id: `play-${Date.now()}-${number}`, x, y, radius: 18 + ((number * 11) % 17), ink: [4, 2, 5, 1][number % 4]!, bright: false }].slice(-10);
    changed((m) => m.drops([...fallen, ...played.current]));
  };

  return (
    <PanesContext.Provider value={context}>
      <View
        ref={frame}
        testID={live ? "marble-moving" : "marble-still"}
        onLayout={({ nativeEvent: { layout } }) => setBox((old) => (old.width === layout.width && old.height === layout.height ? old : { width: layout.width, height: layout.height }))}
        onTouchStart={(event) => {
          touch.current = null;
          at(event, (x, y) => (touch.current = { x, y, moved: false }));
        }}
        onTouchMove={(event) => at(event, follow)}
        onTouchEnd={(event) => at(event, drop)}
        style={{ overflow: "hidden" }}
        {...({ dataSet: { marble: live ? "moving" : "still" } } as object)}
      >
        <StillMarble chapter={chapterId} />
        {box.width > 0 ? (
          <View aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
            <MarbleCanvas width={box.width} height={box.height} onReady={setMarble} onHover={follow} />
          </View>
        ) : null}
        {/* Padding stays off the outer view: a browser would not report the cover growing by it. */}
        <View style={style}>{children}</View>
      </View>
    </PanesContext.Provider>
  );
}
