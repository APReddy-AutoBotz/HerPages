import { en, type Copy } from "./en";
import { te } from "./te";

export type Language = "en" | "te";

/** Builds that people try out with made-up information. A release build sets this to false, and the banner goes with it. */
export const PREVIEW = true;
/** Turns true only when a named person has approved every line of the review table (FR-060). */
export const TELUGU_CHECKED = false;

/** NFR-12: Telugu nobody has checked is never offered in a release. */
export const offered = (preview = PREVIEW, checked = TELUGU_CHECKED): Language[] => (preview || checked ? ["en", "te"] : ["en"]);

let spoken: Language = "en";
export const language = () => spoken;
/** Called while the app draws, so that every sentence drawn after it is in the same language. */
export function speak(next: Language) {
  spoken = offered().includes(next) ? next : "en";
}

type Tree = Record<string | symbol, unknown>;
/** Looks every sentence up at the moment it is read, so `const t = copy.help` stays right after a change of language. */
function live(english: Tree, telugu: Tree | undefined): unknown {
  const inner = new Map<string | symbol, unknown>();
  return new Proxy(english, {
    get(_, key) {
      const [e, t] = [english[key], telugu?.[key]];
      if (typeof e !== "object" || e === null) return spoken === "te" && t !== undefined ? t : e;
      if (!inner.has(key)) inner.set(key, live(e as Tree, t as Tree | undefined));
      return inner.get(key);
    },
  });
}

export const copy = live(en as unknown as Tree, te as unknown as Tree) as Copy;
