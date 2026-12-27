// @ts-expect-error The app is checked without the types of Node, so that nothing of Node gets into it unseen. This test alone reads the app's own source.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import app from "../../app.json";
import { COVER } from "./cover-colours";

const layout = readFileSync(new URL("../../app/_layout.tsx", import.meta.url), "utf8") as string;

describe("the cover over her screens while the app is away", () => {
  it("has the colour that the phone itself shows while it brings the app to the screen, by day and by night", () => {
    const [, splash] = app.expo.plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === "expo-splash-screen") as [string, { backgroundColor: string; dark: { backgroundColor: string } }];
    expect(COVER.day).toBe(splash.backgroundColor);
    expect(COVER.night).toBe(splash.dark.backgroundColor);
  });
  it("is the last thing over all screens, so that it lies above every one of them", () => {
    expect(layout).toMatch(/<\/Stack>\s*<Cover \/>\s*<\/View>/);
  });
});

describe("her screens while her notebook closes", () => {
  it("are not there at all: the bare wall stands in their place before any screen is asked for", () => {
    const closing = layout.indexOf('if (status === "closing") return <View'), screens = layout.indexOf("<Stack ");
    expect(closing).toBeGreaterThan(0);
    expect(screens).toBeGreaterThan(closing);
    // Nothing of the screens is in what stands there for that moment.
    expect(layout.slice(closing, layout.indexOf("\n", closing))).not.toMatch(/Stack|Cover|children/);
  });
});
