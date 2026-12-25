import { describe, expect, it } from "vitest";
import { occurrences, weeklyReminders } from "../index.js";

const off = { enabled: false, from: "22:00", to: "07:00" };
const night = { enabled: true, from: "22:00", to: "07:00" };

describe("TST-025: routines", () => {
  it("repeats on chosen weekdays with one key per day", () => {
    const list = occurrences({ weekdays: [1, 3], time: "18:30" }, off, "2026-12-25", 14);
    expect(list.map((o) => o.key)).toEqual(["2026-12-28", "2026-12-30", "2027-01-04", "2027-01-06"]);
    expect(new Set(list.map((o) => o.key)).size).toBe(list.length);
  });

  it("moves a reminder out of quiet hours, across midnight when needed", () => {
    expect(occurrences({ weekdays: [5], time: "23:15" }, night, "2026-12-25", 1)).toEqual([
      { key: "2026-12-25", date: "2026-12-26", time: "07:00", movedFrom: "23:15" },
    ]);
    expect(occurrences({ weekdays: [5], time: "05:00" }, night, "2026-12-25", 1)[0]).toMatchObject({ date: "2026-12-25", time: "07:00" });
    expect(occurrences({ weekdays: [5], time: "07:00" }, night, "2026-12-25", 1)[0]!.movedFrom).toBeNull();
  });

  it("rings once for routines that share a moment, and never for one that is off", () => {
    const rule = (time: string, ...weekdays: number[]) => ({ time, weekdays });
    const quiet = { enabled: true, from: "22:00", to: "07:00" };
    const routines = [
      { rule: rule("18:00", 1, 3), enabled: true },
      { rule: rule("18:00", 3), enabled: true },
      // Saturday night waits until Sunday morning, where another routine already is.
      { rule: rule("23:30", 6), enabled: true },
      { rule: rule("07:00", 0), enabled: true },
      { rule: rule("12:00", 2), enabled: false },
    ];
    expect(weeklyReminders(routines, quiet)).toEqual([
      { weekday: 0, time: "07:00" }, { weekday: 1, time: "18:00" }, { weekday: 3, time: "18:00" },
    ]);
    expect(weeklyReminders(routines, { ...quiet, enabled: false })).toContainEqual({ weekday: 6, time: "23:30" });
    const everyHour = Array.from({ length: 24 }, (_, h) => ({ rule: rule(`${String(h).padStart(2, "0")}:00`, 0, 1, 2, 3, 4, 5, 6), enabled: true }));
    expect(weeklyReminders(everyHour, { ...quiet, enabled: false })).toHaveLength(60);
  });

  it("plans nothing when no day is chosen", () => {
    expect(occurrences({ weekdays: [], time: "09:00" }, off, "2026-12-25", 30)).toEqual([]);
  });
});
