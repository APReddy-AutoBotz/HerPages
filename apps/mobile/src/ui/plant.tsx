import { growPlant, plantBox, type PlantLeaf, type PlantPage } from "@herpages/plant";
import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import { copy } from "@/copy";
import { useTheme, type ChapterId } from "@/theme/theme";
import { FLOWERS, leafPicture, POTS } from "./plant-pictures";

const useNativeDriver = Platform.OS !== "web";
/** Together these end well inside five seconds, so the plant is at rest while she reads. */
const GROWING = 1700, SWAYING = [500, 850, 850, 800];
/** How the pictures were taken: how much of each its leaf, flower or pot fills, and where the soil is. */
const LEAF_VIEW = 2.2, FLOWER_VIEW = 0.98, POT_RIM = 0.586, POT_SHAPE = 0.7, SOIL = 0.2, POT_FOOT = 0.826;

/** Pages whose leaf she has already seen while the app is open. Ids only, never kept. */
const seen = new Set<string>();
/** Her plant grows in when her Pages are opened, not each time she comes back to Today. */
let grownIn = false;

/** Marks a milestone wherever a Page is listed, as the flower it is on her plant. */
export function Flower({ size = 22 }: { size?: number }) {
  const { chapterId } = useTheme();
  return <Image aria-hidden source={FLOWERS[chapterId ?? "plain"]} style={{ width: size, height: size }} />;
}

/** An empty pot, to show what a chapter looks like in a list. */
export function Pot({ chapter, width }: { chapter: ChapterId | null; width: number }) {
  return <Image aria-hidden source={POTS[chapter ?? "plain"]} style={{ width, height: width * POT_SHAPE }} />;
}

interface PlantProps {
  /** Oldest first. */
  pages: readonly PlantPage[];
  label: string;
  width: number;
  height: number;
  /** Grows in every time it is shown, for a plant that is nobody's yet. */
  always?: boolean;
}

/**
 * Her plant: one leaf for each Page, a flower for each milestone, in a pot of the
 * chapter's colour. A new Page opens as a new leaf when she is back to see it. It never
 * shrinks for a day without writing, so there is nothing here to fall behind with.
 */
export function Plant({ pages, label, width, height, always = false }: PlantProps) {
  const { plant, chapterId, reduceMotion } = useTheme();
  const focused = useIsFocused();
  const drawn = useMemo(() => growPlant(pages), [pages]);
  const box = useMemo(() => plantBox(drawn), [drawn]);
  const pot = Math.min(190, width * 0.86, height * 0.56);
  const potTop = height - 6 - pot * POT_SHAPE * POT_FOOT, soil = potTop + pot * POT_SHAPE * SOIL;
  const scale = Math.min(1.45, width / box.width, soil / box.height);
  const left = width / 2 - (box.x + box.width / 2) * scale * 0.5;
  const [growing] = useState(() => !reduceMotion && (always || !grownIn));
  const [grown] = useState(() => new Animated.Value(growing ? 0 : 1));
  const [sway] = useState(() => new Animated.Value(0));
  // Whatever is there when her Pages are opened grows in together. Only what follows opens by itself.
  useState(() => {
    if (!always && !grownIn) for (const page of pages) seen.add(page.id);
    grownIn = !always;
  });

  const [swing] = useState(() => () =>
    Animated.sequence([1, -0.7, 0.35, 0].map((toValue, i) => Animated.timing(sway, { toValue, duration: SWAYING[i]!, easing: Easing.inOut(Easing.sin), useNativeDriver }))));
  useEffect(() => {
    if (!growing) return;
    const motion = Animated.parallel([Animated.timing(grown, { toValue: 1, duration: GROWING, delay: 150, easing: Easing.linear, useNativeDriver }), swing()]);
    motion.start();
    return () => {
      motion.stop();
      grown.setValue(1);
      sway.setValue(0);
    };
  }, [growing, grown, sway, swing]);

  // The stem rises first and each leaf opens once the stem has passed it.
  const opens = (at: number) => grown.interpolate({ inputRange: [0, at, at + 0.17, at + 0.25, 1.01], outputRange: [0, 0, 1.1, 1, 1] });
  const passed = (leaf: { y: number }) => 0.03 + 0.62 * Math.min(1, -leaf.y / box.height);
  const about = (y: number) => [{ translateY: y - height / 2 }, { translateX: left - width / 2 }] as const;
  const back = (y: number) => [{ translateX: width / 2 - left }, { translateY: height / 2 - y }] as const;
  return (
    <View role="img" aria-label={label} testID="plant" style={{ width, height }} onTouchEnd={reduceMotion ? undefined : () => swing().start()}>
      <Image aria-hidden source={POTS[chapterId ?? "plain"]} style={{ position: "absolute", top: potTop, left: left - pot * 0.465, width: pot, height: pot * POT_SHAPE }} />
      <Animated.View
        aria-hidden
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { transform: [...about(soil), { rotate: sway.interpolate({ inputRange: [-1, 1], outputRange: ["-2.4deg", "2.4deg"] }) }, ...back(soil)] }]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [...about(soil), { scaleY: grown.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.06, 1, 1] }) }, ...back(soil)] }]}>
          <Svg width={width} height={height} style={{ overflow: "visible" }}>
            <G x={left} y={soil} scale={scale}>
              {/* Three strokes, from the shaded side to the light one, make the stem round. */}
              {([["deep", 1, 0], ["side", 0.68, -0.13], ["light", 0.24, -0.24]] as const).map(([tone, wide, aside]) =>
                drawn.stems.map((stem) => <Path key={tone + stem.d} d={stem.d} x={aside * stem.width} stroke={plant.stem[tone]} strokeWidth={stem.width * wide} strokeLinecap="round" strokeLinejoin="round" fill="none" />))}
            </G>
          </Svg>
        </Animated.View>
        {drawn.seed.map((leaf, i) => <Leaf key={i} leaf={{ ...leaf, id: "", flower: false }} grow={growing ? opens(passed(leaf)) : null} focused={focused} left={left} soil={soil} scale={scale} />)}
        {drawn.leaves.map((leaf, i) => <Leaf key={leaf.id} leaf={leaf} grow={growing ? opens(passed(leaf)) : null} focused={focused} left={left} soil={soil} scale={scale} />)}
      </Animated.View>
    </View>
  );
}

function Leaf({ leaf, grow, focused, left, soil, scale }: { leaf: PlantLeaf; grow: Animated.AnimatedInterpolation<number> | null; focused: boolean; left: number; soil: number; scale: number }) {
  const { chapterId, reduceMotion } = useTheme();
  const { id, size } = leaf;
  const [alone] = useState(() => !reduceMotion && grownIn && id !== "" && !seen.has(id));
  const [open] = useState(() => new Animated.Value(alone ? 0 : 1));
  // The Page is saved on another screen, so its leaf waits until she is back to see it.
  useEffect(() => {
    if (!alone || !focused) return;
    if (seen.has(id)) return open.setValue(1);
    seen.add(id);
    const motion = Animated.spring(open, { toValue: 1, delay: 450, stiffness: 60, damping: 7, mass: 1, useNativeDriver });
    motion.start();
    return () => {
      motion.stop();
      open.setValue(1);
    };
  }, [alone, focused, id, open]);
  const { picture, turn } = leafPicture(leaf.angle, leaf.tone);
  const view = size * scale * (leaf.flower ? FLOWER_VIEW : LEAF_VIEW);
  // A leaf turns about its stalk. A flower faces her from the end of a short one.
  const angle = (leaf.angle * Math.PI) / 180, reach = leaf.flower ? size * 0.42 : 0;
  const x = left + (leaf.x + Math.cos(angle) * reach) * scale, y = soil + (leaf.y + Math.sin(angle) * reach) * scale;
  return (
    <Animated.View style={{ position: "absolute", left: x - view / 2, top: y - view / 2, transform: [{ scale: alone ? open : (grow ?? 1) }] }}>
      <Image source={leaf.flower ? FLOWERS[chapterId ?? "plain"] : picture} style={{ width: view, height: view, transform: [{ rotate: `${leaf.flower ? 0 : turn}deg` }] }} />
    </Animated.View>
  );
}

const FIRST: readonly PlantPage[] = Array.from({ length: 21 }, (_, i) => ({ id: `first-${i}`, isMilestone: i === 6 || i === 10 || i === 17 }));

/** What her plant can become, for the screens that are shown before her Pages are open. */
export const FirstPlant = ({ width, height }: { width: number; height: number }) => <Plant always pages={FIRST} label={copy.plant.first} width={width} height={height} />;

/** Words on the left and a plant on the right where there is room for both; one above the other where there is not. */
export function Beside({ children, plant, room }: { children: ReactNode; plant: ReactNode; room: boolean }) {
  return room ? (
    <View>
      <View style={{ position: "absolute", right: -14, bottom: 0 }}>{plant}</View>
      <View style={{ gap: 6 }}>{children}</View>
    </View>
  ) : <View style={{ gap: 6 }}>{children}<View style={{ alignItems: "center" }}>{plant}</View></View>;
}
