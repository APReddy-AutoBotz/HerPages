import { usePreventScreenCapture } from "expo-screen-capture";
import { Platform } from "react-native";
import { wholeAppIsPrivate } from "./whole-app-private";

function useNoPictureOfThisScreen(): void {
  usePreventScreenCapture("recovery-words");
}

/** Leaving a screen allows pictures of the app again. Where the whole app allows none, nothing is asked for and nothing is given back. */
function useNothing(): void {}

/** Keeps recovery words out of screenshots and the recent-apps preview. */
export const usePrivateScreen: () => void = wholeAppIsPrivate(Platform.OS, Platform.Version) ? useNothing : useNoPictureOfThisScreen;
