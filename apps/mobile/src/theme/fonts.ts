import { useFonts } from "expo-font";
import { useEffect, useState } from "react";

/** A browser fetches the lettering from the demo's own address. A slow network shows the system's letters instead of nothing. */
export function useLettering(): boolean {
  const [ready, failed] = useFonts({
    AnekText: require("../../assets/fonts/AnekText.ttf"),
    AnekTextBold: require("../../assets/fonts/AnekTextBold.ttf"),
    AnekDisplay: require("../../assets/fonts/AnekDisplay.ttf"),
    TiroHers: require("../../assets/fonts/TiroHers.ttf"),
    TiroHersItalic: require("../../assets/fonts/TiroHersItalic.ttf"),
  });
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  return ready || failed !== null || waited;
}
