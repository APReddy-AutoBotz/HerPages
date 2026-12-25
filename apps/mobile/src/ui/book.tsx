import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, PanResponder, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { copy, dayAndMonth } from "@/copy";
import { CHAPTERS } from "@/features/personas";
import { useTheme, coverOf, type ChapterId } from "@/theme/theme";
import { Txt } from "./kit";
import { MarbleScrap } from "./marble";

/** A stack this tall already reads as a thick book; past it, one line stands for several Pages. */
const MOST_SHEETS = 64;
const BLANK_SHEETS = 3;

export interface SheetMark {
  id: string;
  isMilestone: boolean;
  /** Given only where she may leaf through them. */
  title?: string;
  occurredOn?: string;
}

/** Pages she has already watched go into the stack while the app is open. Ids only, never kept. */
const seen = new Set<string>();

function thin(pages: readonly SheetMark[]): readonly SheetMark[] {
  if (pages.length <= MOST_SHEETS) return pages;
  return Array.from({ length: MOST_SHEETS }, (_, i) => {
    const group = pages.slice(Math.floor((i * pages.length) / MOST_SHEETS), Math.floor(((i + 1) * pages.length) / MOST_SHEETS));
    return { ...group[0]!, isMilestone: group.some((p) => p.isMilestone) };
  });
}

/** Paper is never cut quite evenly. The unevenness is fixed by position, so it does not flicker. */
const uneven = (index: number) => 12 + ((index * 7) % 5);

function Sheet({ index, mark, id, height, finger }: { height: number; index: number; mark: string | null; id?: string; finger?: Animated.Value }) {
  const { colors, edge, reduceMotion } = useTheme();
  const focused = useIsFocused();
  const [arrives] = useState(() => id !== undefined && !reduceMotion && !seen.has(id));
  const [slide] = useState(() => new Animated.Value(arrives ? 0 : 1));
  // The Page is saved on another screen, so the sheet waits until she is back to see it.
  useEffect(() => {
    if (!arrives || !focused || id === undefined) return;
    if (seen.has(id)) return slide.setValue(1);
    seen.add(id);
    const motion = Animated.timing(slide, { toValue: 1, duration: 620, delay: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false });
    motion.start();
    return () => {
      motion.stop();
      slide.setValue(1);
    };
  }, [arrives, focused, id, slide]);
  return (
    <Animated.View
      style={[
        book.sheet,
        { backgroundColor: mark ?? colors.surface, borderColor: mark ?? edge, marginRight: mark ? 5 : uneven(index), height },
        arrives && { height: slide.interpolate({ inputRange: [0, 1], outputRange: [0, height] }), marginLeft: slide.interpolate({ inputRange: [0, 1], outputRange: [-360, -20] }) },
        // The sheets nearest her finger stand out, the way they do along a thumb.
        finger && { transform: [
          { translateX: finger.interpolate({ inputRange: [index - 4, index, index + 4], outputRange: [0, 14, 0], extrapolate: "clamp" }) },
          { scaleY: finger.interpolate({ inputRange: [index - 3, index, index + 3], outputRange: [1, 1.9, 1], extrapolate: "clamp" }) },
        ] },
      ]}
    />
  );
}

const AWAY = -10;

/**
 * The edges of her Pages under the cover: one sheet for each, a coloured one for a
 * milestone, and a few blank ones waiting. It only ever gets thicker. It never
 * shows gaps, days or a target. With `onOpen` she can run a finger along it, and the
 * Page under her finger says its name. The same Pages are always in the My Pages list.
 */
export function PageEdges({ pages, total, onOpen }: { pages: readonly SheetMark[]; total: number; onOpen?: (id: string) => void }) {
  const { cover, colors, reduceMotion } = useTheme();
  const { width } = useWindowDimensions();
  const focused = useIsFocused();
  // Whatever is there when the book is first opened simply is there. Only what follows moves.
  useState(() => {
    if (seen.size === 0) for (const page of pages) seen.add(page.id);
    if (seen.size === 0) seen.add("opened");
  });
  // The first few Pages are thicker, so a new book already has a body.
  const height = total <= 8 ? 6 : total <= 24 ? 5 : 4;
  const sheets = useMemo(() => thin(pages), [pages]);
  const [finger] = useState(() => new Animated.Value(AWAY));
  const [found, setFound] = useState<{ sheet: SheetMark; x: number } | null>(null);
  const latest = useRef({ sheets, width });
  useEffect(() => {
    latest.current = { sheets, width };
  });

  // The book riffles once when it is first seen, which also shows that it can.
  const many = sheets.length;
  const [riffles] = useState(() => many > 2 && !reduceMotion && onOpen !== undefined);
  useEffect(() => {
    if (!riffles) return;
    finger.setValue(-4);
    const motion = Animated.timing(finger, { toValue: latest.current.sheets.length + 6, duration: 900, delay: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: false });
    motion.start(({ finished }) => finished && finger.setValue(AWAY));
    return () => motion.stop();
  }, [riffles, finger]);

  useEffect(() => {
    if (!found) return;
    const timer = setTimeout(() => setFound(null), 5000);
    return () => clearTimeout(timer);
  }, [found]);
  if (!focused && found) setFound(null);

  const [hand] = useState(() => {
    const feel = (x: number) => {
      const { sheets: here, width: across } = latest.current;
      if (here.length === 0) return;
      const index = Math.max(0, Math.min(here.length - 1, Math.round(((x - 24) / Math.max(1, across - 48)) * (here.length - 1))));
      finger.stopAnimation();
      finger.setValue(index);
      setFound({ sheet: here[index]!, x });
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, { dx, dy }) => Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy),
      // Scrolling the page wins over a finger that is only passing.
      onPanResponderTerminationRequest: (_, { dx, dy }) => Math.abs(dy) > Math.abs(dx),
      onPanResponderGrant: (_, { x0 }) => feel(x0),
      onPanResponderMove: (_, { moveX }) => feel(moveX),
      onPanResponderRelease: () => Animated.timing(finger, { toValue: AWAY, duration: 0, delay: 4800, useNativeDriver: false }).start(),
      onPanResponderTerminate: () => {
        finger.setValue(AWAY);
        setFound(null);
      },
    });
  });

  const card = Math.min(270, width - 40);
  return (
    <View>
      <View role="img" aria-label={copy.book.edges(total)} style={{ overflow: "hidden" }} {...(onOpen ? hand.panHandlers : {})}>
        {sheets.map((page, i) => <Sheet key={page.id} height={height} index={i} mark={page.isMilestone ? cover.mark : null} id={page.id} finger={onOpen && !reduceMotion ? finger : undefined} />)}
        {Array.from({ length: BLANK_SHEETS }, (_, i) => <Sheet key={`blank-${i}`} height={height} index={i + 3} mark={null} />)}
        <View style={[book.backCover, { backgroundColor: cover.fill }]} />
      </View>
      {found && onOpen ? (
        <Pressable role="link" onPress={() => onOpen(found.sheet.id)} style={[book.found, { width: card, left: Math.max(20, Math.min(width - card - 20, found.x - card / 2)), backgroundColor: colors.surface, borderColor: found.sheet.isMilestone ? cover.mark : colors.border }]}>
          <Txt variant="hersHeading" numberOfLines={1}>{found.sheet.title || copy.pages.untitled}</Txt>
          {found.sheet.occurredOn ? <Txt variant="small" tone="mutedText">{`${dayAndMonth(found.sheet.occurredOn)} ${found.sheet.occurredOn.slice(0, 4)}`}</Txt> : null}
        </Pressable>
      ) : null}
    </View>
  );
}

/** A small closed book in one chapter's paper, to tell chapters apart in a list. */
export function BookSwatch({ chapter }: { chapter: ChapterId | null }) {
  const { dark, edge, colors } = useTheme();
  const { fill } = coverOf(chapter, dark);
  return (
    <View aria-hidden style={book.swatch}>
      <View style={{ height: 46, flexDirection: "row", borderTopRightRadius: 4, overflow: "hidden" }}>
        <View style={{ width: 8, backgroundColor: fill }} />
        <View style={{ flex: 1 }}><MarbleScrap chapter={chapter} /></View>
      </View>
      {[0, 1, 2].map((i) => <View key={i} style={{ height: 3, marginRight: 3, backgroundColor: colors.surface, borderBottomWidth: 1, borderColor: edge }} />)}
      <View style={{ height: 3, backgroundColor: fill, borderBottomRightRadius: 4 }} />
    </View>
  );
}

/** A whole life as one book: ten chapters, and the edge of each marbled in its own paper. */
export function LifeEdges({ thickness = 15 }: { thickness?: number }) {
  const { cover, dark } = useTheme();
  return (
    <View role="img" aria-label={copy.book.life} style={{ overflow: "hidden" }}>
      {CHAPTERS.map(({ id }, i) => (
        <View key={id} style={{ height: thickness, marginRight: uneven(i * 3), overflow: "hidden", borderTopRightRadius: 2, borderBottomRightRadius: 2 }}>
          <MarbleScrap chapter={id} />
          {/* Light along the top of each bundle of pages, shadow where it meets the next. */}
          <View style={[StyleSheet.absoluteFill, { borderTopWidth: 1, borderBottomWidth: 2, borderTopColor: dark ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.6)", borderBottomColor: "rgba(29,21,40,0.28)" }]} />
        </View>
      ))}
      <View style={[book.backCover, { backgroundColor: cover.fill }]} />
    </View>
  );
}

/** The ribbon marks a milestone. It hangs from the top edge of its sheet. */
export function Ribbon({ height = 44, right = 22, top = -1 }: { height?: number; right?: number; top?: number }) {
  const { cover } = useTheme();
  const color = cover.mark;
  return (
    <View aria-hidden style={{ position: "absolute", top, right, width: 18 }}>
      <View style={{ height, backgroundColor: color }} />
      <View style={{ width: 0, height: 0, borderTopWidth: 8, borderTopColor: color, borderLeftWidth: 9, borderRightWidth: 9, borderLeftColor: color, borderRightColor: color, borderBottomWidth: 8, borderBottomColor: "transparent", marginTop: -8 }} />
    </View>
  );
}

/** One loose sheet of her paper. */
export function Paper({ children, ribbon = false }: { children: ReactNode; ribbon?: boolean }) {
  const { colors, line } = useTheme();
  return (
    <View style={[book.paper, { backgroundColor: colors.surface, borderColor: line }]}>
      {ribbon ? <Ribbon height={50} /> : null}
      {children}
    </View>
  );
}

export function RuledLines({ count }: { count: number }) {
  const { edge } = useTheme();
  return (
    <View aria-hidden style={{ gap: 31, paddingTop: 4 }}>
      {Array.from({ length: count }, (_, i) => <View key={i} style={{ height: 1, backgroundColor: edge }} />)}
    </View>
  );
}

const book = StyleSheet.create({
  // Longer than the page is wide, so nothing shows behind when a sheet is drawn out.
  sheet: { borderBottomWidth: 1, borderRightWidth: 1, marginLeft: -20 },
  found: { position: "absolute", top: "100%", marginTop: -6, borderWidth: 1, borderTopWidth: 4, borderRadius: 4, paddingHorizontal: 16, paddingVertical: 10, boxShadow: "0 18px 36px -12px rgba(29,21,40,0.5)" },
  swatch: { width: 48, boxShadow: "0 8px 14px -8px rgba(29,21,40,0.6)" },
  backCover: { height: 6 },
  paper: { borderRadius: 3, borderWidth: 1, paddingHorizontal: 22, paddingTop: 24, paddingBottom: 26, gap: 14, boxShadow: "0 1px 2px rgba(29,21,40,0.08), 0 22px 40px -22px rgba(29,21,40,0.45)" },
});
