import { useMemo } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { encode } from "uqr";

const QUIET = 4;

/** Always dark on white, also in the dark theme, because cameras expect it. */
export function QrCode({ text, label, size }: { text: string; label: string; size: number }) {
  const { path, side } = useMemo(() => {
    const { data } = encode(text, { ecc: "M", border: 0 });
    const rows = data.map((row, y) => row.map((dark, x) => (dark ? `M${x + QUIET} ${y + QUIET}h1v1h-1z` : "")).join(""));
    return { path: rows.join(""), side: data.length + 2 * QUIET };
  }, [text]);
  return (
    <View role="img" aria-label={label} style={{ width: size, height: size, borderRadius: 16, overflow: "hidden", backgroundColor: "#FFFFFF", alignSelf: "center" }}>
      <Svg aria-hidden width={size} height={size} viewBox={`0 0 ${side} ${side}`}><Path d={path} fill="#000000" /></Svg>
    </View>
  );
}
