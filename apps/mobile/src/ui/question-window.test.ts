// @ts-expect-error The app is checked without the types of Node, so that nothing of Node gets into it unseen. This test alone reads the app's own source.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const HERE = new URL(".", import.meta.url), APP = new URL("../../app/", import.meta.url), SRC = new URL("../", import.meta.url);
/** Every source file of the app under a folder, with what it says. */
function sources(folder: URL): { name: string; says: string }[] {
  return (readdirSync(folder, { withFileTypes: true }) as { name: string; isDirectory(): boolean }[]).flatMap((entry) => {
    if (entry.isDirectory()) return sources(new URL(`${entry.name}/`, folder));
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [{ name: new URL(entry.name, folder).pathname, says: readFileSync(new URL(entry.name, folder), "utf8") as string }] : [];
  });
}

describe("the window that the phone draws a question in", () => {
  const windows = [...sources(APP), ...sources(SRC)].flatMap(({ name, says }) => [...says.matchAll(/<Modal\b[^>]*>/g)].map(([tag]) => ({ name, tag })));

  it("is opened in one place only, so that every question is covered and closed the same way", () => {
    expect(windows.map(({ name }) => name)).toEqual([new URL("kit.tsx", HERE).pathname]);
  });
  // The phone's own fading of a window goes on after the window's contents were taken away, with what it showed
  // last. When the notebook closes behind an open question, that would be the question, with her words in it.
  it("comes and goes at once: the phone fades nothing of it, the app fades the question itself", () => {
    for (const { tag } of windows) expect(tag).toContain('animationType="none"');
  });
  it("has the cover as the last thing in it, above the question", () => {
    const kit = readFileSync(new URL("kit.tsx", HERE), "utf8") as string;
    expect(kit).toMatch(/<Cover \/>\s*<\/Modal>/);
  });
});
