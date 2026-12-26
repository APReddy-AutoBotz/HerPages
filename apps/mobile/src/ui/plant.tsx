import { mix } from "@herpages/design-tokens";
import { leafAt, placePlant, plantShape, plantsOf, SHADE_WIDER, tableLine, type Leaf, type PlantKind } from "@herpages/plant";
import type { Growth } from "@herpages/vault-core";
import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { copy } from "@/copy";
import { usePaper, useTheme } from "@/theme/theme";
import { Between, useFocusRing, useType } from "./kit";
import { BLOSSOMS, PLANTS, SHADES } from "./plant-pictures";

/** A drop of water as it lies on a leaf in this sun. It lets the leaf show through. */
const DROP = require("@herpages/plant/room/drop.webp") as number;

const useNativeDriver = Platform.OS !== "web";
/**
 * The plant grows leaf by leaf like a film of a real one. Where the drops only pass, they stay a moment and dry.
 * Everything is at rest well inside five seconds.
 */
const START = 200, GROWING = 2000, HOLD = 1400, DRYING = 500;
/** A leaf that opens by itself starts after this long, its label comes down when it is open, and its drop forms after that. */
const LEAF_OPENS = 450, LABEL_FOLLOWS = 1000, DROP_FORMS = 1250;
/** The drop in its picture is three quarters of the picture's width. */
const DROP_PICTURE = 128 / 96;
const THREAD = "#F3E3C3";

/** Leaves she has already seen open while the app is open. Ids only, never kept. */
const seen = new Set<string>();
/** Her plant grows in when her Pages are opened, not each time she comes back to Today. */
let grownIn = false;

/** What a leaf has to say for itself. A finished step has no flower, a milestone and a goal she reached have one. */
export type PlantLeaf = Leaf<Pick<Growth, "id" | "title" | "remarkable">>;
/** The pictures that open on a plant: every leaf, and the flower of the ones that have one. */
const partsOf = (leaves: readonly PlantLeaf[]) => leaves.flatMap(({ item }) => (item.remarkable ? [item.id, `flower ${item.id}`] : [item.id]));

/** Marks a milestone wherever a Page is listed, as the flower it is on her plant. */
export function Flower({ size = 22 }: { size?: number }) {
  return <Image aria-hidden source={BLOSSOMS[0]} style={{ width: size, height: size }} />;
}

interface PlantProps {
  kind: PlantKind;
  leaves: readonly PlantLeaf[];
  label: string;
  width: number;
  /** The most it may take, the name above it included. A low plant takes less. */
  height: number;
  /** hers: grows in once. goal: only a new leaf opens. always: grows in every time, for a plant that is nobody's yet. still: a small picture in a list. */
  motion?: "hers" | "goal" | "always" | "still";
  /**
   * Drops of water that hold the number of each leaf, and a paper label with the name of one leaf.
   * stay: the drops are always there. pass: they form when her Pages are opened, and dry again.
   */
  dew?: "stay" | "pass";
  /** The leaf whose name hangs above the plant. Left out, the plant keeps track itself: the newest, or the one she touched. */
  named?: number | null;
  onChoose?: (number: number) => void;
  /** She pressed the name of a leaf. */
  onOpen?: (number: number) => void;
  /** What the label says while there is no leaf. */
  empty?: string;
}

/** How much of the height the label above a plant needs. An empty pot is spoken for in a whole sentence, which may take two lines. */
const useAbove = (count: number) => useType("hersSmall").lineHeight! * (count === 0 ? 2 : 1) + 22;

/** How far above its lower edge the wall behind a plant meets the table, for the screen that draws both. */
export function useStanding(kind: PlantKind, count: number, width: number, height: number): number {
  const above = useAbove(count);
  return tableLine(kind, placePlant(kind, count, { width, height: height - above }));
}

/**
 * A photographed plant with one leaf for each thing she did. The pictures lie on top of each
 * other in the order they were taken, so the plant always looks like the real one did with
 * that many leaves. Nothing on it ever wilts or falls, so there is nothing to fall behind with.
 *
 * The plant itself stays clean. What a leaf stands for hangs above it on a paper label, and its
 * number is held by a drop of water on it.
 */
export function Plant({ kind, leaves, label, width, height, motion = "hers", dew, named, onChoose, onOpen, empty }: PlantProps) {
  const { reduceMotion, ground: standsOn, wall, dark } = useTheme();
  const focused = useIsFocused();
  const screen = useWindowDimensions().width;
  const [growing] = useState(() => !reduceMotion && motion !== "still" && (motion === "always" || (motion === "hers" && !grownIn)));
  const [grown] = useState(() => new Animated.Value(growing ? 0 : 1));
  const [dry] = useState(() => new Animated.Value(1));
  const [dewy, setDewy] = useState(growing && dew === "pass");
  const [touched, setTouched] = useState<number | null>(null);
  const [first] = useState(() => new Set(partsOf(leaves)));
  // Whatever is there when her Pages are opened grows in together. Only what follows opens by itself.
  useState(() => {
    if (motion !== "hers") return;
    if (!grownIn) for (const part of partsOf(leaves)) seen.add(part);
    grownIn = true;
  });
  useEffect(() => {
    if (!growing) return;
    const film = Animated.timing(grown, { toValue: 1, duration: GROWING, delay: START, easing: Easing.linear, useNativeDriver });
    const whole = dew === "pass" ? Animated.sequence([film, Animated.timing(dry, { toValue: 0, duration: DRYING, delay: HOLD, easing: Easing.in(Easing.quad), useNativeDriver })]) : film;
    whole.start(({ finished }) => finished && setDewy(false));
    return () => {
      whole.stop();
      grown.setValue(1);
    };
  }, [growing, grown, dry, dew]);

  // A leaf that opens while she watches gets its drop too: it forms when the leaf is open, shows its number and dries.
  const [fresh, setFresh] = useState<number | null>(null);
  const [wet] = useState(() => new Animated.Value(0));
  const known = useRef(leaves.length);
  const newestNow = leaves.at(-1)?.number;
  useEffect(() => {
    if (!focused) return;
    const before = known.current;
    known.current = leaves.length;
    if (dew !== "pass" || motion !== "hers" || reduceMotion || newestNow === undefined || leaves.length <= before) return;
    setFresh(newestNow);
    const film = Animated.sequence([
      Animated.timing(wet, { toValue: 1, duration: 320, delay: DROP_FORMS, easing: Easing.out(Easing.back(1.6)), useNativeDriver }),
      Animated.timing(wet, { toValue: 0, duration: DRYING, delay: 1700, easing: Easing.in(Easing.quad), useNativeDriver }),
    ]);
    film.start(({ finished }) => finished && setFresh(null));
    return () => {
      film.stop();
      wet.setValue(0);
    };
  }, [focused, leaves.length, newestNow, dew, motion, reduceMotion, wet]);

  const { base, pot, leaves: places } = plantShape(kind);
  const speaks = dew !== undefined;
  const above = useAbove(leaves.length) * (speaks ? 1 : 0);
  const ground = placePlant(kind, leaves.length, { width, height: height - above });
  const placed = { ...ground, top: ground.top + above };
  const at = ([x, y, w, h]: readonly [number, number, number, number]) => ({ left: placed.left + x * placed.width, top: placed.top + y * placed.height, width: w * placed.width, height: h * placed.height });
  const point = ([x, y]: readonly [number, number]) => ({ x: placed.left + x * placed.width, y: placed.top + y * placed.height });
  const count = leaves.length, share = 0.72 / Math.max(1, count);
  const opens = (i: number) => grown.interpolate({ inputRange: [0, i * share + 0.001, i * share + 0.13, i * share + 0.2, 1.01], outputRange: [0, 0, 1.05, 1, 1] });
  // What is on the plant when it is first drawn grows in together. A leaf or a flower that comes later opens by itself.
  const together = (id: string, i: number) => (growing && first.has(id) ? opens(i) : null);
  const ready = grown.interpolate({ inputRange: [0, 0.9, 1], outputRange: [0, 0, 1] });

  const newest = leaves.at(-1)?.number ?? null;
  const chosen = named !== undefined ? named : touched ?? newest;
  const shown = leaves.findIndex(({ number }) => number === chosen);
  // On her own plant the others step back while she looks at one leaf.
  const apart = dew === "pass" && touched !== null && shown >= 0;
  const choose = (x: number, y: number) => {
    const found = leafAt(kind, count, placed, x, y);
    if (found === null) return setTouched(null);
    const { number } = leaves[found]!;
    setTouched(number === touched ? null : number);
    onChoose?.(number);
  };
  const veil = mix(wall, "#000000", 0.3);
  const picture = (i: number) => (!apart ? null : <Image source={PLANTS[kind][i]!} tintColor={i === shown + 1 ? "#FFFFEB" : veil} style={[styles.layer, at(i === 0 ? base : places[i - 1]!.box), { opacity: i === shown + 1 ? 0.1 : 0.42 }]} />);
  const drop = (i: number) => Math.min(30, Math.max(21, places[i]!.room * placed.height * 1.6));
  const named_ = shown >= 0 ? leaves[shown]! : null;
  return (
    <View testID="plant" style={{ width, height: ground.needs + above }}>
      <View
        role="img" aria-label={label} style={StyleSheet.absoluteFill}
        {...(speaks ? { onStartShouldSetResponder: () => true, onResponderRelease: ({ nativeEvent }: { nativeEvent: { locationX: number; locationY: number } }) => choose(nativeEvent.locationX, nativeEvent.locationY) } : {})}
      >
        <View aria-hidden style={[StyleSheet.absoluteFill, { pointerEvents: "none" }]}>
          {/* Where the plant keeps the sun off the wall behind it. It grows with the plant. */}
          {standsOn !== "wall" ? null : (growing ? SHADES[kind].slice(0, count + 1) : [SHADES[kind][count]!]).map((shade, n, all) => {
            const from = n * share + 0.08, last = n === all.length - 1;
            const opacity = !growing ? 1 : grown.interpolate(n === 0
              ? { inputRange: [0, share + 0.08, share + 0.081, 1.01], outputRange: last ? [1, 1, 1, 1] : [1, 1, 0, 0] }
              : { inputRange: [0, from, from + 0.001, from + share, from + share + 0.001, 1.02], outputRange: last ? [0, 0, 1, 1, 1, 1] : [0, 0, 1, 1, 0, 0] });
            return <Animated.Image key={n} source={shade} tintColor={wall} style={[styles.layer, { left: placed.left - (SHADE_WIDER - 1) * placed.width, top: placed.top, width: placed.width * SHADE_WIDER, height: placed.height, opacity }]} />;
          })}
          {/* By night the room is dark and so is the plant. */}
          <View style={[StyleSheet.absoluteFill, dark && ({ filter: "brightness(0.62)" } as object)]}>
            <Image testID="pot" source={PLANTS[kind][0]} style={[styles.layer, at(base)]} />
            {picture(0)}
            {leaves.map(({ item }, i) => [
              <Opening key={item.id} id={item.id} grow={together(item.id, i)} still={motion !== "hers"} focused={focused} picture={PLANTS[kind][i + 1]!} box={at(places[i]!.box)} foot={{ x: width / 2, y: at(pot).top }} />,
              apart ? <View key={`${item.id} apart`}>{picture(i + 1)}</View> : null,
            ])}
            {leaves.map(({ item, number }, i) => {
              if (!item.remarkable) return null;
              const { x, y } = point(places[i]!.tag), size = Math.max(speaks ? 44 : 16, placed.height * 0.14);
              const box = { left: x - size / 2, top: y - size / 2, width: size, height: size };
              // The flowers of the other leaves step back with them.
              return <Opening key={`flower ${item.id}`} id={`flower ${item.id}`} grow={together(`flower ${item.id}`, i + 1)} still={motion !== "hers"} focused={focused} picture={BLOSSOMS[number % BLOSSOMS.length]!} box={box} foot={{ x: box.left + size / 2, y: box.top + size / 2 }} faint={apart && i !== shown} flower />;
            })}
          </View>
          {!speaks ? null : leaves.map(({ item, number }, i) => {
            // A drop forms on a leaf as soon as the leaf has opened.
            const forms = growing ? grown.interpolate({ inputRange: [0, i * share + 0.14, i * share + 0.22, i * share + 0.28, 1.01], outputRange: [0, 0, 1.14, 1, 1] }) : null;
            if (dew === "stay" || dewy) return <Dew key={item.id} number={number} at={point(places[i]!.tag)} size={drop(i)} forms={forms} dries={dew === "pass" ? dry : null} chosen={dew === "stay" && number === chosen} />;
            if (apart) return i === shown ? <Dew key={item.id} number={number} at={point(places[i]!.tag)} size={drop(i)} forms={null} dries={null} chosen={false} /> : null;
            return number === fresh ? <Dew key={item.id} number={number} at={point(places[i]!.tag)} size={drop(i)} forms={wet} dries={null} chosen={false} /> : null;
          })}
        </View>
      </View>
      {!speaks ? null : named_ ? (
        <Named
          key={named_.item.id} number={named_.number} name={nameOf(named_.item)} said={named_.number === newest ? copy.plant.newest(named_.number, nameOf(named_.item)) : copy.plant.named(named_.number, nameOf(named_.item))}
          at={point(places[shown]!.tag)} above={above} width={width} reach={Math.max(0, (screen - width) / 2 - 14)} shows={growing && first.has(named_.item.id) ? ready : null} wet={dew === "stay" || apart}
          {...(motion === "hers" ? { opens: named_.item.id } : {})}
          {...(onOpen ? { onPress: () => onOpen(named_.number) } : {})}
        />
      ) : empty && count === 0 ? (
        <Named name={empty} said={empty} at={{ x: placed.left + ((pot[0] + pot[2]) / 2) * placed.width, y: placed.top + pot[1] * placed.height + 16 }} above={above} width={width} reach={Math.max(0, (screen - width) / 2 - 14)} shows={null} wet />
      ) : null}
    </View>
  );
}

export const nameOf = (item: { title: string }) => item.title || copy.pages.untitled;

interface DewProps {
  number: number;
  at: { x: number; y: number };
  size: number;
  forms: Animated.AnimatedInterpolation<number> | Animated.Value | null;
  dries: Animated.Value | null;
  chosen: boolean;
}

/** A drop of water on a leaf, with the number of the leaf in it. A decoration, because every leaf is also in a list in words. */
function Dew({ number, at, size, forms, dries, chosen }: DewProps) {
  const { grounds } = useTheme();
  const wide = size * DROP_PICTURE;
  const opacity = forms && dries ? Animated.multiply(forms.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" }), dries) : forms ? forms.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" }) : dries ?? 1;
  return (
    <Animated.View style={[styles.dew, { left: at.x - wide / 2, top: at.y - wide / 2, width: wide, height: wide, opacity, transform: [{ scale: forms ?? 1 }] }]}>
      {chosen ? <View style={[styles.ring, { width: size + 8, height: size + 8, borderRadius: size / 2 + 4, borderColor: grounds.wall.colors.text }]} /> : null}
      <Image source={DROP} style={{ position: "absolute", width: wide, height: wide }} />
      <Text allowFontScaling={false} style={[styles.number, { fontSize: size < 23 ? 14 : size < 27 ? 15 : 16 }]}>{number}</Text>
    </Animated.View>
  );
}

interface NamedProps {
  number?: number;
  name: string;
  /** What a screen reader says for it. */
  said: string;
  /** Where on the plant the thread ends. */
  at: { x: number; y: number };
  above: number;
  width: number;
  /** How far the label may reach past the plant on either side. */
  reach: number;
  shows: Animated.AnimatedInterpolation<number> | null;
  /** There is a drop where the thread ends, so the thread stops short of it. */
  wet: boolean;
  /** The leaf this label names, if it is one that can open while she watches. Its label comes down once it has. */
  opens?: string;
  onPress?: () => void;
}

/** The name of one leaf on a paper label that hangs above the plant, with a thread down to the leaf, as gardeners do it. */
function Named({ number, name, said, at, above, width, reach, shows, wet, opens, onPress }: NamedProps) {
  const { colors } = usePaper();
  const { reduceMotion } = useTheme();
  const { ring, handlers } = useFocusRing();
  const focused = useIsFocused();
  const type = useType("hersSmall");
  const [wide, setWide] = useState(0);
  // A leaf she has not seen open yet opens first, on the screen she is looking at. Its label follows it.
  const [waits] = useState(() => opens !== undefined && !reduceMotion && !shows && grownIn && !seen.has(opens));
  // A label that is hung on another leaf comes down onto it.
  const [hung] = useState(() => new Animated.Value(reduceMotion || shows ? 1 : 0));
  useEffect(() => {
    if (!wide || (waits && !focused)) return;
    const motion = Animated.timing(hung, { toValue: 1, duration: 220, delay: waits ? LABEL_FOLLOWS : 0, easing: Easing.out(Easing.cubic), useNativeDriver });
    motion.start();
    return () => motion.stop();
  }, [hung, wide, waits, focused]);
  // The label hangs to the side its leaf is on, and never leaves the screen. What is said of an empty pot hangs over its middle.
  const wanted = number === undefined ? at.x - wide / 2 : at.x - (at.x > width * 0.6 ? wide - 70 : 26);
  const left = Math.max(-reach, Math.min(width + reach - wide, wanted));
  const hook = Math.max(left + 22, Math.min(left + wide - 22, at.x + 10)), low = above - 12;
  const paper = [styles.label, { backgroundColor: colors.surface }];
  const hangs = [{ translateX: left + reach }, { rotate: "-1.4deg" }];
  const words = (
    <>
      {number === undefined ? null : (
        <View style={[styles.count, { backgroundColor: colors.action }]}><Text allowFontScaling={false} style={[styles.counted, { color: colors.onAction }]}>{number}</Text></View>
      )}
      <Between />
      <Text numberOfLines={number === undefined ? 2 : 1} style={[type, { color: colors.text, flexShrink: 1 }]}>{name}</Text>
    </>
  );
  const measure = ({ nativeEvent }: { nativeEvent: { layout: { width: number } } }) => setWide(nativeEvent.layout.width);
  return (
    <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: wide ? shows ?? hung : 0, transform: [{ translateY: hung.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) }] }]}>
      <View aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Path d={`M ${at.x + 2} ${at.y - (wet ? 13 : 4)} Q ${at.x + 8} ${(at.y + low) / 2} ${hook} ${low}`} stroke={THREAD} strokeWidth={1.2} fill="none" />
        </Svg>
      </View>
      {/* The label is as wide as its words need, wherever it hangs. */}
      <View pointerEvents="box-none" style={[styles.row, { left: -reach, width: width + 2 * reach }]}>
        {onPress ? (
          <Pressable role="link" aria-label={said} onPress={onPress} onLayout={measure} {...handlers} style={({ pressed }) => [paper, { transform: [...hangs, { scale: pressed ? 0.97 : 1 }] }, ring]}>{words}</Pressable>
        ) : (
          <View onLayout={measure} style={[paper, { transform: hangs }]}>{words}</View>
        )}
      </View>
    </Animated.View>
  );
}

interface OpeningProps {
  id: string;
  grow: Animated.AnimatedInterpolation<number> | null;
  still: boolean;
  focused: boolean;
  picture: number;
  box: { left: number; top: number; width: number; height: number };
  /** Where the plant leaves the earth. A leaf opens out from the side that is nearest to it. */
  foot: { x: number; y: number };
  faint?: boolean;
  flower?: boolean;
}

function Opening({ id, grow, still, focused, picture, box, foot, faint, flower }: OpeningProps) {
  const { reduceMotion } = useTheme();
  const [alone] = useState(() => !still && !reduceMotion && grownIn && grow === null && !seen.has(id));
  const [open] = useState(() => new Animated.Value(alone ? 0 : 1));
  // What she did is saved on another screen, so its leaf waits until she is back to see it.
  useEffect(() => {
    if (!alone || !focused) return;
    if (seen.has(id)) return open.setValue(1);
    seen.add(id);
    const motion = Animated.spring(open, { toValue: 1, delay: LEAF_OPENS, stiffness: 55, damping: 8, mass: 1, useNativeDriver });
    motion.start();
    return () => {
      motion.stop();
      open.setValue(1);
    };
  }, [alone, focused, id, open]);
  const scale = alone ? open : grow;
  const testID = flower ? "flower" : "leaf";
  if (!scale) return <Image testID={testID} source={picture} style={[styles.layer, box, faint && styles.faint]} />;
  const x = Math.max(0, Math.min(box.width, foot.x - box.left)) - box.width / 2, y = Math.max(0, Math.min(box.height, foot.y - box.top)) - box.height / 2;
  return <Animated.Image testID={testID} source={picture} style={[styles.layer, box, faint && styles.faint, { transform: [{ translateX: x }, { translateY: y }, { scale }, { translateX: -x }, { translateY: -y }] }]} />;
}

const FIRST = 16;

/** What her plant can become, for the screens that are shown before her Pages are open. Its leaves are named in the language she reads. */
export function FirstPlant({ width, height }: { width: number; height: number }) {
  const { language } = useTheme();
  const leaves = useMemo<readonly PlantLeaf[]>(() => {
    const examples = copy.plant.examples;
    return Array.from({ length: FIRST }, (_, i) => ({ number: i + 1, item: { id: `first-${i}`, title: examples[i % examples.length]!, remarkable: i === 6 || i === 11 || i === 14 } }));
    // The sentences are other ones in another language.
  }, [language]);
  return <Plant motion="always" kind="heart" leaves={leaves} dew="stay" label={copy.plant.first} width={width} height={height} />;
}
/** How far above its lower edge the wall meets the table behind that plant. */
export const useFirstStanding = (width: number, height: number) => useStanding("heart", FIRST, width, height);

/** A small plant for a list, with as many leaves as `count`. */
export function SmallPlant({ kind, count, flower = false, size }: { kind: PlantKind; count: number; flower?: boolean; size: number }) {
  const [plant] = plantsOf(kind, Array.from({ length: count }, (_, i) => ({ id: `${i}`, title: "", remarkable: flower && i === count - 1 })));
  return <View aria-hidden><Plant motion="still" kind={plant!.kind} leaves={plant!.leaves} label="" width={size} height={size} /></View>;
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  faint: { opacity: 0.45 },
  dew: { position: "absolute", alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", borderWidth: 2 },
  number: { fontFamily: "AnekDisplay", lineHeight: 19, color: "#FFFFFF", textAlign: "center", textShadowColor: "rgba(0,40,26,0.95)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  row: { position: "absolute", top: 0, alignItems: "flex-start" },
  label: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 36, paddingVertical: 4, paddingLeft: 6, paddingRight: 14, borderRadius: 5, boxShadow: "0 1px 1px rgba(0,0,0,0.25), 0 8px 16px -6px rgba(0,0,0,0.45)" },
  count: { minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  counted: { fontFamily: "AnekDisplay", fontSize: 19, lineHeight: 24 },
});
