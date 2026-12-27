/**
 * When an open notebook has to lock because she was away from the app for too long.
 *
 * Time counts from the moment she leaves an open notebook. While it is locked there is nothing to count: the phone's
 * own sheet that asks for her face or her passcode covers the app as well, and a slow answer there used to lock the
 * notebook in the moment it opened.
 */
export function awayWatch() {
  let leftAt: number | null = null;
  return {
    /** The app is covered or in the background. */
    left(open: boolean, now: number): void {
      if (open) leftAt ??= now;
    },
    /** She is back. True if the notebook has to lock now. */
    back(open: boolean, now: number, allowedMs: number): boolean {
      const tooLong = open && leftAt !== null && now - leftAt > allowedMs;
      leftAt = null;
      return tooLong;
    },
  };
}
