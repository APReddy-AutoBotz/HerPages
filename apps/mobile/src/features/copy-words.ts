import { ArchiveError, checkArchive, wordsToSecret } from "@herpages/vault-archive";
import { copy } from "@/copy";
import { deps } from "@/vault/vault-provider";

/** Explains a problem with typed words, or returns null when they are well formed. */
export function wordsProblem(typed: string): string | null {
  const t = copy.openCopy;
  const result = wordsToSecret(typed);
  if ("secret" in result) {
    result.secret.fill(0);
    return null;
  }
  if (result.problem === "count") return t.count(result.found);
  return result.problem === "unknown" ? t.unknown(result.words.slice(0, 4).join(", ")) : t.checksum;
}

export function copyProblem(error: unknown): string {
  return error instanceof ArchiveError ? copy.openCopy.problems[error.problem] : copy.openCopy.failed;
}

export const checkCopy = (lines: AsyncIterable<string>, words: string) => checkArchive(lines, words, deps.aead);
