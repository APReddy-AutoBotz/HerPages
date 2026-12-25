import { expect, it } from "vitest";
import { instantOf, wallTimeOf } from "../zoned-time.js";

it("reads a deadline on the organizer's clock", () => {
  expect(instantOf("2026-12-31T23:59", "Asia/Kolkata")?.toISOString()).toBe("2026-12-31T18:29:00.000Z");
  expect(instantOf("2026-07-01T09:00", "Europe/London")?.toISOString()).toBe("2026-07-01T08:00:00.000Z");
  expect(instantOf("2026-01-01T09:00", "Europe/London")?.toISOString()).toBe("2026-01-01T09:00:00.000Z");
  // Near a clock change on either side.
  expect(instantOf("2026-03-29T00:30", "Europe/London")?.toISOString()).toBe("2026-03-29T00:30:00.000Z");
  expect(instantOf("2026-03-29T03:30", "Europe/London")?.toISOString()).toBe("2026-03-29T02:30:00.000Z");
  expect(wallTimeOf(new Date("2026-12-31T18:29:00Z"), "Asia/Kolkata")).toBe("2026-12-31T23:59");
});

it("refuses a time that does not exist", () => {
  expect(instantOf("2026-03-29T01:30", "Europe/London")).toBeNull();
  expect(instantOf("2026-02-30T10:00", "Asia/Kolkata")).toBeNull();
  expect(instantOf("tomorrow", "Asia/Kolkata")).toBeNull();
  expect(instantOf("2026-01-01T10:00", "Mars/Base")).toBeNull();
});
