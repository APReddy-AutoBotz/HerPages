import { describe, expect, it } from "vitest";
import { awayWatch, coversOnLeaving } from "./away";

const MINUTE = 60_000;

describe("being away from an open notebook", () => {
  it("locks it after more than the allowed time, and not before", () => {
    const watch = awayWatch();
    watch.left(true, 0);
    expect(watch.back(true, MINUTE, MINUTE)).toBe(false);
    watch.left(true, 2 * MINUTE);
    expect(watch.back(true, 3 * MINUTE + 1, MINUTE)).toBe(true);
  });

  it("counts from the first moment she left, however often the phone says so", () => {
    const watch = awayWatch();
    watch.left(true, 0);
    watch.left(true, 50_000);
    expect(watch.back(true, 61_000, MINUTE)).toBe(true);
  });

  it("starts again each time she comes back", () => {
    const watch = awayWatch();
    watch.left(true, 0);
    expect(watch.back(true, 30_000, MINUTE)).toBe(false);
    watch.left(true, 40_000);
    expect(watch.back(true, 90_000, MINUTE)).toBe(false);
  });

  it("gives her longer when she went to choose a photo", () => {
    const watch = awayWatch();
    watch.left(true, 0);
    expect(watch.back(true, 4 * MINUTE, 5 * MINUTE)).toBe(false);
  });
});

describe("the phone asking for her face while the notebook is locked", () => {
  it("does not lock the notebook in the moment it opens, however long she took", () => {
    const watch = awayWatch();
    // The phone's sheet covers the app. The notebook is still locked.
    watch.left(false, 0);
    // Two minutes later she is recognised: the notebook is open when the app is uncovered.
    expect(watch.back(true, 2 * MINUTE, MINUTE)).toBe(false);
  });

  it("has nothing to lock if the notebook was closed while she was away", () => {
    const watch = awayWatch();
    watch.left(true, 0);
    expect(watch.back(false, 5 * MINUTE, MINUTE)).toBe(false);
  });
});

describe("covering her screens when the app is put away", () => {
  it("covers them when the app goes to the background with her notebook open", () => {
    expect(coversOnLeaving("background", true, false)).toBe(true);
  });

  it("has nothing to cover while her notebook is closed, or while a sample is on the screen", () => {
    expect(coversOnLeaving("background", false, false)).toBe(false);
  });

  it("leaves them as they are while the app only stands behind a sheet of the phone that it opened itself", () => {
    expect(coversOnLeaving("background", true, true)).toBe(false);
  });

  it("leaves them as they are under the phone's own notices, where the app is still on the screen", () => {
    expect(coversOnLeaving("inactive", true, false)).toBe(false);
    expect(coversOnLeaving("active", true, false)).toBe(false);
  });
});
