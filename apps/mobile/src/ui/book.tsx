import { useIsFocused } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { covers, stages } from "@herpages/design-tokens";
import { copy } from "@/copy";
import { CHAPTERS } from "@/features/personas";
import { chapterPalette, coverOf, useTheme, type ChapterId } from "@/theme/theme";

/** A stack this tall already reads as a thick book; past it, one line stands for several Pages. */
const MOST_SHEETS = 64;
const BLANK_SHEETS = 3;

export interface SheetMark {
  id: string;
  isMilestone: boolean;
}

/** Pages she has already watched go into the stack while the app is open. Ids only, never kept. */
const seen = new Set<string>();

function thin(pages: readonly SheetMark[]): readonly SheetMark[] {
  if (pages.length <= MOST_SHEETS) return pages;
  return Array.from({ length: MOST_SHEETS }, (_, i) => {
    const group = pages.slice(Math.floor((i * pages.length) / MOST_SHEETS), Math.floor(((i + 1) * pages.length) / MOST_SHEETS));
    return { id: group[0]!.id, isMilestone: group.some((p) => p.isMilestone) };
  });
}

/** Paper is never cut quite evenly. The unevenness is fixed by position, so it does not flicker. */
const uneven = (index: number) => 12 + ((index * 7) % 5);

function Sheet({ index, mark, id, height }: { height: number; index: number; mark: string | null; id?: string }) {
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
        arrives && { height: slide.interpolate({ inputRange: [0, 1], outputRange: [0, height] }), transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [-320, 0] }) }] },
      ]}
    />
  );
}

/**
 * The edges of her Pages under the cover: one sheet for each, a coloured one for a
 * milestone, and a few blank ones waiting. It only ever gets thicker. It never
 * shows gaps, days or a target.
 */
export function PageEdges({ pages, total }: { pages: readonly SheetMark[]; total: number }) {
  const { cover } = useTheme();
  // Whatever is there when the book is first opened simply is there. Only what follows moves.
  useState(() => {
    if (seen.size === 0) for (const page of pages) seen.add(page.id);
    if (seen.size === 0) seen.add("opened");
  });
  // The first few Pages are thicker, so a new book already has a body.
  const height = total <= 8 ? 6 : total <= 24 ? 5 : 4;
  return (
    <View role="img" aria-label={copy.book.edges(total)} style={{ overflow: "hidden" }}>
      {thin(pages).map((page, i) => <Sheet key={page.id} height={height} index={i} mark={page.isMilestone ? cover.mark : null} id={page.id} />)}
      {Array.from({ length: BLANK_SHEETS }, (_, i) => <Sheet key={`blank-${i}`} height={height} index={i + 3} mark={null} />)}
      <View style={[book.backCover, { backgroundColor: cover.fill }]} />
    </View>
  );
}

/** A small closed book in one chapter's colours, to tell chapters apart in a list. */
export function BookSwatch({ chapter }: { chapter: ChapterId | null }) {
  const { dark } = useTheme();
  const { accent1, accent2 } = chapterPalette(chapter);
  const { fill, mark } = coverOf(chapter, dark);
  return (
    <View aria-hidden style={{ width: 40 }}>
      <View style={{ height: 38, backgroundColor: fill, borderTopRightRadius: 3 }} />
      {[accent2, mark, accent1].map((paint, i) => <View key={i} style={{ height: 3, marginRight: 3, marginTop: 1, backgroundColor: paint }} />)}
      <View style={{ height: 3, marginTop: 1, backgroundColor: fill, borderBottomRightRadius: 3 }} />
    </View>
  );
}

/** A whole life as one book: ten chapters, painted on the edges of the paper. */
export function LifeEdges({ thickness = 5 }: { thickness?: number }) {
  const { cover, dark } = useTheme();
  return (
    <View role="img" aria-label={copy.book.life} style={{ overflow: "hidden" }}>
      {CHAPTERS.map(({ id }, chapter) => {
        const { accent1, accent2, warm } = stages[id];
        const paints = [covers[id].cover, accent2, covers[id].cover, warm, accent1];
        return Array.from({ length: thickness }, (_, i) => (
          <View key={`${id}-${i}`} style={{ height: 4, marginRight: uneven(chapter * thickness + i), backgroundColor: paints[i % paints.length], borderBottomWidth: 1, borderColor: dark ? "rgba(0,0,0,0.4)" : "rgba(255,255,255,0.55)" }} />
        ));
      })}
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
  sheet: { borderBottomWidth: 1, borderRightWidth: 1 },
  backCover: { height: 6 },
  paper: { borderRadius: 3, borderWidth: 1, paddingHorizontal: 22, paddingTop: 24, paddingBottom: 26, gap: 14, overflow: "hidden" },
});
