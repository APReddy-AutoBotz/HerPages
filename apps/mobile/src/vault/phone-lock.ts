/**
 * HerPages has no password of its own: her Pages open after the phone's own check of who is holding it. A phone on
 * which no code, pattern, fingerprint or face is set up has nobody to ask. There the notebook opens with one press,
 * and the screens say so plainly.
 *
 * "Nobody to ask" is the phone's word and never this app's guess. The phone is asked every time. The notebook opens
 * without a check only when the phone refuses for the one reason that no screen lock is set up, and says the same
 * when it is asked what is set up. Every other refusal leaves the notebook locked: a cancelled question, a fault of
 * the phone, an answer this app has never heard of. A phone that cannot say what is set up is not a phone without a
 * lock.
 */

/** The reason each kind of phone gives when it refuses because no screen lock is set up at all. */
const NO_SCREEN_LOCK: Readonly<Record<string, string>> = { ios: "passcode_not_set", android: "not_enrolled" };

/**
 * `refusal` is the reason the phone gave for not confirming who holds it. `nothingSetUp` is its answer to the other
 * question, what is set up on it, which on an iPhone also reads "nothing" when the phone could not answer.
 */
export function opensWithoutACheck(os: string, refusal: string | undefined, nothingSetUp: boolean): boolean {
  return nothingSetUp && refusal !== undefined && NO_SCREEN_LOCK[os] === refusal;
}
