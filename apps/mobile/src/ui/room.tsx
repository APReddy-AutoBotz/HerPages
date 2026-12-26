import { useEffect, useId, useState } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useTheme } from "@/theme/theme";

/** Where the sun falls through the window, and the shade of the leaves outside it. White, and only as solid as the light or the shade is strong. */
const PATCH = require("@herpages/plant/room/patch.webp") as number, LEAVES = require("@herpages/plant/room/leaves.webp") as number;
/**
 * The pictures of the light show more wall than a phone is wide, so that only their middle is on the screen. They are
 * 1.2 times as high as wide, and the wall meets the table 0.96 of their width below their upper edge.
 */
const ON_SCREEN = 0.7, SHAPE = 1.2, LINE = 0.96, WIDEST = 560;
/** Under the words the shade passes into the light over this height. */
const FADE = 72;
const useNativeDriver = Platform.OS !== "web";
/**
 * A breath of air in the leaves outside the window: they swing a little, less each time, and hang still again. As
 * parts of the time it takes, and as parts of the widest swing.
 */
const BREATH = 4000, SWINGS = 2.2, STEPS = 44;
const AIR = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
const SWING = AIR.map((t) => (t === 1 ? 0 : Math.exp(-3.4 * t) * Math.sin(2 * Math.PI * SWINGS * t)));

/**
 * Her room, behind everything else on a screen: the wall in the chapter's colour, the sun through a window on it,
 * the shade of leaves, and the table. The sun always comes from the right, so the upper left stays in calm shade
 * for words. `stand` is how far above the lower edge the wall meets the table. `words` is how far down from the
 * upper edge words stand on the wall: the sun stays off that part whatever the size of the phone or of the plant, as
 * if something above the window kept it off, so that they are read on the plain colour of the wall.
 */
export function Room({ stand, words }: { stand: number; words: number }) {
  const { wall, light, reduceMotion } = useTheme();
  const { width } = useWindowDimensions();
  // The sun comes out as she comes in, and the air moves the leaves outside once. Then the room is still.
  const [sun] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  const [air] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduceMotion) return sun.setValue(1);
    const motion = Animated.parallel([
      Animated.timing(sun, { toValue: 1, duration: 900, delay: 120, easing: Easing.out(Easing.cubic), useNativeDriver }),
      Animated.timing(air, { toValue: 1, duration: BREATH, delay: 200, easing: Easing.linear, useNativeDriver }),
    ]);
    motion.start();
    return () => {
      motion.stop();
      sun.setValue(1);
      air.setValue(1);
    };
  }, [sun, air, reduceMotion]);
  const swing = (most: number, unit = "") => air.interpolate({ inputRange: AIR, outputRange: SWING.map((part) => (unit ? `${(part * most).toFixed(3)}${unit}` : part * most)) as number[] });
  const id = `table${useId().replace(/\W/g, "")}`;
  const wide = Math.min(width, WIDEST) / ON_SCREEN, under = (SHAPE - LINE) * wide;
  const box = { position: "absolute", left: (width - wide) / 2, width: wide, height: wide * SHAPE, bottom: stand - under } as const;
  const whole = { width: wide, height: wide * SHAPE };
  return (
    <View aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* Pulling the page down shows more wall, never a gap above it. */}
      <View style={[styles.wall, { bottom: stand, backgroundColor: wall }]} />
      <Animated.View style={[box, { opacity: sun }]}><Image source={PATCH} tintColor={light} style={whole} /></Animated.View>
      <Animated.View style={[box, { opacity: 0.9, transform: [{ translateX: swing(7) }, { rotate: swing(1.5, "deg") }] }]}><Image source={LEAVES} tintColor={wall} style={whole} /></Animated.View>
      {words > 0 ? (
        <>
          <View style={[styles.wall, { height: 600 + words, backgroundColor: wall }]} />
          <View style={[styles.table, { top: words, height: FADE }]}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={wall} stopOpacity={1} />
                  <Stop offset="1" stopColor={wall} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill={`url(#${id}w)`} />
            </Svg>
          </View>
        </>
      ) : null}
      {/* The table is the same colour a little deeper, and deepest where it meets the wall. */}
      <View style={[styles.table, { height: under, bottom: stand - under }]}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000000" stopOpacity={0.24} />
              <Stop offset={Math.min(1, 70 / under)} stopColor="#000000" stopOpacity={0.1} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0.1} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { position: "absolute", left: 0, right: 0, top: -600 },
  table: { position: "absolute", left: 0, right: 0 },
});
