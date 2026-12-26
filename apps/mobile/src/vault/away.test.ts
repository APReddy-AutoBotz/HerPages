import { describe, expect, it } from "vitest";
import { awayWatch } from "./away";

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
