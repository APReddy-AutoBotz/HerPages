import { useEffect, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { StillMarble } from "./marble";

const OPENING = 1100, CLOSING = 520;

/**
 * The front board of her book, swinging on its spine: away when the book is opened, shut
 * when it is locked. It lies over the screen for about a second, takes no touches and
 * hides nothing from a screen reader, and with reduced motion it is not there at all.
 */
export function Board({ open }: { open: boolean }) {
  const { reduceMotion } = useTheme();
  const [before, setBefore] = useState(open);
  const [swing, setSwing] = useState<"open" | "shut" | null>(null);
  if (before !== open) {
    setBefore(open);
    setSwing(reduceMotion ? null : open ? "open" : "shut");
  }
  return swing ? <Swinging key={swing} to={swing} onDone={() => setSwing(null)} /> : null;
}

function Swinging({ to, onDone }: { to: "open" | "shut"; onDone: () => void }) {
  const { chapterId, cover } = useTheme();
  const { width, height } = useWindowDimensions();
  const [there] = useState(() => new Animated.Value(1));
  const [turn] = useState(() => new Animated.Value(to === "open" ? 0 : 1));
  useEffect(() => {
    const useNativeDriver = Platform.OS !== "web";
    const motion = to === "open"
      ? Animated.timing(turn, { toValue: 1, duration: OPENING, delay: 120, easing: Easing.bezier(0.6, 0, 0.2, 1), useNativeDriver })
      : Animated.sequence([
          Animated.timing(turn, { toValue: 0, duration: CLOSING, easing: Easing.bezier(0.5, 0, 0.7, 1), useNativeDriver }),
          Animated.timing(there, { toValue: 0, duration: 260, delay: 90, useNativeDriver }),
        ]);
    motion.start(({ finished }) => finished && onDone());
    return () => motion.stop();
    // The movement runs once from start to end; a new one gets a new key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const angle = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-98deg"] });
  return (
    <Animated.View aria-hidden pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 10, overflow: "hidden", opacity: there }]}>
      {/* The page brightens as the board lets the light in. */}
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#1D1528", opacity: turn.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }) }]} />
      <Animated.View
        style={[board.front, { width, height, boxShadow: "24px 0 60px rgba(29,21,40,0.6)" }, {
          // Turning about the left edge is written as moves around the middle, which every platform treats alike.
          transform: [{ perspective: 1600 }, { translateX: -width / 2 }, { rotateY: angle }, { translateX: width / 2 }],
        }]}
      >
        <StillMarble chapter={chapterId} />
        <View style={[board.spine, { backgroundColor: cover.fill }]} />
        <View style={board.crease} />
        <View style={[board.plate, { top: height * 0.3, backgroundColor: cover.fill, borderColor: cover.ink }]}>
          <View style={{ height: 1.5, width: 74, backgroundColor: cover.ink }} />
          <View style={{ height: 5, width: 74, backgroundColor: cover.mark }} />
          <View style={{ height: 1.5, width: 74, backgroundColor: cover.ink }} />
        </View>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "#1D1528", opacity: turn.interpolate({ inputRange: [0, 1], outputRange: [0, 0.6] }) }]} />
      </Animated.View>
    </Animated.View>
  );
}

const board = StyleSheet.create({
  front: { position: "absolute", top: 0, left: 0, borderTopRightRadius: 10, borderBottomRightRadius: 10, overflow: "hidden" },
  spine: { position: "absolute", left: 0, top: 0, bottom: 0, width: 46 },
  crease: { position: "absolute", left: 46, top: 0, bottom: 0, width: 5, backgroundColor: "rgba(0,0,0,0.28)" },
  plate: { position: "absolute", left: "50%", marginLeft: -56, width: 158, height: 104, borderRadius: 4, borderWidth: 1.5, alignItems: "center", justifyContent: "center", gap: 9 },
});
