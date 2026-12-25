import { entropyToMnemonic, mnemonicToEntropy } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";

/**
 * The 256-bit recovery secret written as 24 ordinary words (BIP-39). This is an
 * encoding with a checksum, not a password: nobody chooses the words, and a
 * mistyped word is noticed before any archive is touched.
 */
export const WORD_COUNT = 24;

export function secretToWords(secret: Uint8Array): string[] {
  if (secret.length !== 32) throw new Error("Recovery secret must be 32 bytes");
  return entropyToMnemonic(secret, wordlist).split(" ");
}

/** Accepts capitals, commas, line breaks and the numbers people copy along with the words. */
export function splitWords(typed: string): string[] {
  return typed.normalize("NFKC").toLowerCase().split(/[^a-z]+/).filter(Boolean);
}

export type WordsProblem = { problem: "count"; found: number } | { problem: "unknown"; words: string[] } | { problem: "checksum" };

export function wordsToSecret(typed: string): { secret: Uint8Array } | WordsProblem {
  const words = splitWords(typed);
  const unknown = words.filter((word) => !wordlist.includes(word));
  if (unknown.length > 0) return { problem: "unknown", words: unknown };
  if (words.length !== WORD_COUNT) return { problem: "count", found: words.length };
  try {
    return { secret: mnemonicToEntropy(words.join(" "), wordlist) };
  } catch {
    return { problem: "checksum" };
  }
}
