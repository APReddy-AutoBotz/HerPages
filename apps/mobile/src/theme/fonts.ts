import { loadAsync, useFonts } from "expo-font";
import { useEffect, useState } from "react";
import type { Language } from "@/copy";

/** A browser fetches the lettering from the demo's own address. A slow network shows the system's letters instead of nothing. */
export function useLettering(language: Language): boolean {
  const [ready, failed] = useFonts({
    AnekText: require("../../assets/fonts/AnekText.ttf"),
    AnekTextBold: require("../../assets/fonts/AnekTextBold.ttf"),
    AnekDisplay: require("../../assets/fonts/AnekDisplay.ttf"),
    TiroHers: require("../../assets/fonts/TiroHers.ttf"),
    TiroHersItalic: require("../../assets/fonts/TiroHersItalic.ttf"),
  });
  // Fetched only by someone who chose Telugu. Until it is there the phone shows its own Telugu letters.
  useEffect(() => {
    if (language === "te") loadAsync({ AnekTelugu: require("../../assets/fonts/AnekTelugu.ttf"), AnekTeluguBold: require("../../assets/fonts/AnekTeluguBold.ttf") }).catch(() => undefined);
  }, [language]);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaited(true), 3000);
    return () => clearTimeout(timer);
  }, []);
  return ready || failed !== null || waited;
}
