import { leafAt, placePlant, plantShape, plantsOf, type Leaf, type PlantKind } from "@herpages/plant";
import type { Growth } from "@herpages/vault-core";
import { useIsFocused } from "expo-router";
import { useEffect, useState } from "react";
import { Animated, Easing, Image, Platform, StyleSheet, Text, View } from "react-native";
import { copy } from "@/copy";
import { useTheme } from "@/theme/theme";
import { BLOSSOMS, PLANTS } from "./plant-pictures";

const useNativeDriver = Platform.OS !== "web";
/** The plant grows leaf by leaf like a film of a real one, and is at rest well inside five seconds. */
const GROWING = 2200, TAG = 21, NAME = 190, ABOVE = 34;

/** Leaves she has already seen open while the app is open. Ids only, never kept. */
const seen = new Set<string>();
/** Her plant grows in when her Pages are opened, not each time she comes back to Today. */
let grownIn = false;

/** What a leaf has to say for itself. A finished step has no flower, a milestone and a goal she reached have one. */
export type PlantLeaf = Leaf<Pick<Growth, "id" | "title" | "remarkable">>;

/** Marks a milestone wherever a Page is listed, as the flower it is on her plant. */
export function Flower({ size = 22 }: { size?: number }) {
  return <Image aria-hidden source={BLOSSOMS[0]} style={{ width: size, height: size }} />;
}

interface PlantProps {
  kind: PlantKind;
  leaves: readonly PlantLeaf[];
  label: string;
  width: number;
  /** The most it may take. A low plant takes less. */
  height: number;
  /** hers: grows in once. goal: only a new leaf opens. always: grows in every time, for a plant that is nobody's yet. still: a small picture in a list. */
  motion?: "hers" | "goal" | "always" | "still";
  /** Numbers on the leaves. */
  numbered?: boolean;
  /** The number of the leaf whose name is shown on it. */
  named?: number | null;
  onChoose?: (number: number) => void;
}

/**
 * A photographed plant with one leaf for each thing she did. The pictures lie on top of each
 * other in the order they were taken, so the plant always looks like the real one did with
 * that many leaves. Nothing on it ever wilts or falls, so there is nothing to fall behind with.
 */
export function Plant({ kind, leaves, label, width, height, motion = "hers", numbered = false, named = null, onChoose }: PlantProps) {
  const { reduceMotion } = useTheme();
  const focused = useIsFocused();
  const [growing] = useState(() => !reduceMotion && motion !== "still" && (motion === "always" || (motion === "hers" && !grownIn)));
  const [grown] = useState(() => new Animated.Value(growing ? 0 : 1));
  // Whatever is there when her Pages are opened grows in together. Only what follows opens by itself.
  useState(() => {
    if (motion !== "hers") return;
    if (!grownIn) for (const { item } of leaves) seen.add(item.id);
    grownIn = true;
  });
  useEffect(() => {
    if (!growing) return;
    const film = Animated.timing(grown, { toValue: 1, duration: GROWING, delay: 200, easing: Easing.linear, useNativeDriver });
    film.start();
    return () => {
      film.stop();
      grown.setValue(1);
    };
  }, [growing, grown]);

  const { base, tops, leaves: places } = plantShape(kind);
  // The name of a leaf stands above the whole plant, so it never covers another number.
  const above = named !== null && leaves.length > 0 ? ABOVE : 0;
  const ground = placePlant(kind, leaves.length, { width, height: height - above });
  const placed = { ...ground, top: ground.top + above };
  const at = ([x, y, w, h]: readonly [number, number, number, number]) => ({ left: placed.left + x * placed.width, top: placed.top + y * placed.height, width: w * placed.width, height: h * placed.height });
  const share = 0.72 / Math.max(1, leaves.length);
  const opens = (i: number) => grown.interpolate({ inputRange: [0, i * share + 0.001, i * share + 0.13, i * share + 0.2, 1.01], outputRange: [0, 0, 1.05, 1, 1] });
  const ready = grown.interpolate({ inputRange: [0, 0.9, 1], outputRange: [0, 0, 1] });
  const choose = (x: number, y: number) => {
    const found = leafAt(kind, leaves.length, placed, x, y);
    if (found !== null) onChoose?.(leaves[found]!.number);
  };
  return (
    <View
      role="img" aria-label={label} testID="plant" style={{ width, height: ground.needs + above }}
      {...(onChoose ? { onStartShouldSetResponder: () => true, onResponderRelease: ({ nativeEvent }: { nativeEvent: { locationX: number; locationY: number } }) => choose(nativeEvent.locationX, nativeEvent.locationY) } : {})}
    >
      <View aria-hidden style={[StyleSheet.absoluteFill, { pointerEvents: "none" }]}>
        <Image source={PLANTS[kind][0]} style={[styles.layer, at(base)]} />
        {leaves.map(({ item }, i) => <Opening key={item.id} id={item.id} grow={growing ? opens(i) : null} still={motion !== "hers"} focused={focused} picture={PLANTS[kind][i + 1]!} box={at(places[i]!.box)} foot={{ x: width / 2, y: at(plantShape(kind).pot).top }} />)}
        {leaves.map(({ item, number }, i) => {
          if (!item.remarkable) return null;
          const [x, y] = places[i]!.tag, size = Math.max(numbered ? 50 : 16, placed.height * 0.14);
          const box = { left: placed.left + x * placed.width - size / 2, top: placed.top + y * placed.height - size / 2, width: size, height: size };
          return <Opening key={`flower ${item.id}`} id={`flower ${item.id}`} grow={growing ? opens(i + 1) : null} still={motion !== "hers"} focused={focused} picture={BLOSSOMS[number % BLOSSOMS.length]!} box={box} foot={{ x: box.left + size / 2, y: box.top + size / 2 }} />;
        })}
        {numbered ? (
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: growing ? ready : 1 }]}>
            {leaves.map(({ item, number }, i) => {
              if (number !== named) return null;
              const [x, y] = places[i]!.tag;
              return <Name key={item.id} name={nameOf(item)} x={placed.left + x * placed.width} y={placed.top + y * placed.height} top={placed.top + tops[leaves.length]! * placed.height - above + 2} width={width} />;
            })}
            {leaves.map(({ item, number }, i) => {
              const [x, y] = places[i]!.tag;
              return <Tag key={item.id} number={number} chosen={number === named} x={placed.left + x * placed.width} y={placed.top + y * placed.height} />;
            })}
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

export const nameOf = (item: { title: string }) => item.title || copy.pages.untitled;

/** The number on a leaf. A decoration, because every leaf is also in a list in words. */
function Tag({ number, chosen, x, y }: { number: number; chosen: boolean; x: number; y: number }) {
  const { colors } = useTheme();
  const wide = Math.max(TAG, 9 + `${number}`.length * 7.5);
  return (
    <View style={[styles.tag, { width: wide, height: TAG, left: x - wide / 2, top: y - TAG / 2, backgroundColor: chosen ? colors.action : "rgba(18,48,28,0.84)" }]}>
      <Text allowFontScaling={false} style={[styles.number, { color: chosen ? colors.onAction : "#FFFFFF" }]}>{number}</Text>
    </View>
  );
}

/** The name of one leaf, on a sign above the plant with a thin stick down to the leaf, as gardeners do it. */
function Name({ name, x, y, top, width }: { name: string; x: number; y: number; top: number; width: number }) {
  const { colors } = useTheme();
  const [wide, setWide] = useState(0);
  const left = Math.max(2, Math.min(width - wide - 2, x - wide / 2));
  return (
    <View style={{ position: "absolute", left: 0, top, opacity: wide ? 1 : 0 }}>
      <View style={[styles.stick, { left: x - 1, height: Math.max(0, y - top), backgroundColor: colors.action }]} />
      <View onLayout={({ nativeEvent }) => setWide(nativeEvent.layout.width)} style={[styles.name, { left, backgroundColor: colors.action }]}>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.number, { color: colors.onAction }]}>{name}</Text>
      </View>
    </View>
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
}

function Opening({ id, grow, still, focused, picture, box, foot }: OpeningProps) {
  const { reduceMotion } = useTheme();
  const [alone] = useState(() => !still && !reduceMotion && grownIn && grow === null && !seen.has(id));
  const [open] = useState(() => new Animated.Value(alone ? 0 : 1));
  // What she did is saved on another screen, so its leaf waits until she is back to see it.
  useEffect(() => {
    if (!alone || !focused) return;
    if (seen.has(id)) return open.setValue(1);
    seen.add(id);
    const motion = Animated.spring(open, { toValue: 1, delay: 450, stiffness: 55, damping: 8, mass: 1, useNativeDriver });
    motion.start();
    return () => {
      motion.stop();
      open.setValue(1);
    };
  }, [alone, focused, id, open]);
  const scale = alone ? open : grow;
  if (!scale) return <Image source={picture} style={[styles.layer, box]} />;
  const x = Math.max(0, Math.min(box.width, foot.x - box.left)) - box.width / 2, y = Math.max(0, Math.min(box.height, foot.y - box.top)) - box.height / 2;
  return <Animated.Image source={picture} style={[styles.layer, box, { transform: [{ translateX: x }, { translateY: y }, { scale }, { translateX: -x }, { translateY: -y }] }]} />;
}

const EXAMPLES = copy.plant.examples;
const FIRST: readonly PlantLeaf[] = Array.from({ length: 16 }, (_, i) => ({ number: i + 1, item: { id: `first-${i}`, title: EXAMPLES[i % EXAMPLES.length]!, remarkable: i === 6 || i === 11 || i === 14 } }));

/** What her plant can become, for the screens that are shown before her Pages are open. */
export const FirstPlant = ({ width, height }: { width: number; height: number }) => <Plant motion="always" kind="heart" leaves={FIRST} numbered label={copy.plant.first} width={width} height={height} />;

/** A small plant for a list, with as many leaves as `count`. */
export function SmallPlant({ kind, count, flower = false, size }: { kind: PlantKind; count: number; flower?: boolean; size: number }) {
  const [plant] = plantsOf(kind, Array.from({ length: count }, (_, i) => ({ id: `${i}`, title: "", remarkable: flower && i === count - 1 })));
  return <View aria-hidden><Plant motion="still" kind={plant!.kind} leaves={plant!.leaves} label="" width={size} height={size} /></View>;
}

const styles = StyleSheet.create({
  layer: { position: "absolute" },
  name: { alignSelf: "flex-start", maxWidth: NAME, height: 26, borderRadius: 13, paddingHorizontal: 12, justifyContent: "center", boxShadow: "0 2px 6px rgba(16,32,20,0.4)" },
  stick: { position: "absolute", top: 0, width: 2 },
  tag: { position: "absolute", borderRadius: 15, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.55)" },
  number: { fontFamily: "AnekDisplay", fontSize: 14, lineHeight: 18 },
});
