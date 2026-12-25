import { usePreventScreenCapture } from "expo-screen-capture";

/** Keeps recovery words out of screenshots and the recent-apps preview. */
export function usePrivateScreen(): void {
  usePreventScreenCapture("recovery-words");
}
