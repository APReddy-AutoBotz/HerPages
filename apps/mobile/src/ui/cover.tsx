import { StyleSheet, useColorScheme, View } from "react-native";
import { useCover } from "@/vault/vault-provider";
import { COVER } from "./cover-colours";

/**
 * One plain colour over everything of hers, from the moment she puts the app away with her notebook open.
 *
 * The phone draws the app again before it tells the app that it is back, and what it draws is whatever was there
 * when she left. If she was away for too long the notebook closes then, but only after the phone has drawn her Page
 * once more. With the cover in place it draws the cover. The cover goes as soon as the app knows that she was away
 * for a short time only, and otherwise together with her screens.
 *
 * It lies over whatever it is put last in: once over all screens, and once in every dialog, which the phone draws
 * in a window of its own above them.
 */
export function Cover() {
  const { covered, touched } = useCover();
  const night = useColorScheme() === "dark";
  if (!covered) return null;
  return <View aria-hidden onTouchStart={touched} style={[StyleSheet.absoluteFill, { backgroundColor: night ? COVER.night : COVER.day }]} />;
}
