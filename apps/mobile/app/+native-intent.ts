/**
 * Nothing links into the app yet, so a link from another app or a message opens no screen: it starts the app
 * where she would start it herself, or leaves her where she is. This also keeps text that a stranger wrote
 * away from the code that takes links apart.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (__DEV__) return path;
  return initial ? "/" : null;
}
