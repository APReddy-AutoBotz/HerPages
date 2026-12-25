import { describe, expect, it } from "vitest";
import { addDays, ageOn, civilDateOf, parseCivilDate, storageLabels, weekdayOf } from "../index.js";

describe("civil dates", () => {
  it("rejects dates that do not exist", () => {
    for (const bad of ["2026-02-29", "2026-13-01", "2026-00-10", "26-1-1", "", "2026-04-31"]) {
      expect(parseCivilDate(bad)).toBeNull();
    }
    expect(parseCivilDate("2024-02-29")).toEqual({ year: 2024, month: 2, day: 29 });
  });

  it("counts completed years, including leap-day birthdays", () => {
    expect(ageOn("2008-12-26", "2026-12-25")).toBe(17);
    expect(ageOn("2008-12-25", "2026-12-25")).toBe(18);
    expect(ageOn("2008-02-29", "2026-02-28")).toBe(17);
    expect(ageOn("2008-02-29", "2026-03-01")).toBe(18);
    expect(ageOn("1920-01-01", "2026-12-25")).toBe(106);
    expect(ageOn("2030-01-01", "2026-12-25")).toBeNull();
  });

  it("does calendar arithmetic without time zones", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(weekdayOf("2026-12-25")).toBe(5);
    expect(civilDateOf(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("FR-005: storage labels", () => {
  it("never shows the same label for local save, pending backup, backup and sharing", () => {
    const local = storageLabels({ save: "saved", backup: "off" });
    const pending = storageLabels({ save: "saved", backup: "pending" });
    const backed = storageLabels({ save: "saved", backup: "backed_up" });
    const shared = storageLabels({ save: "saved", backup: "off", audience: "selected_people" });
    expect(new Set([local, pending, backed, shared].map((l) => l.join())).size).toBe(4);
  });

  it("claims nothing about storage until a save succeeds", () => {
    expect(storageLabels({ save: "unsaved", backup: "backed_up" })).toEqual(["not_saved"]);
    expect(storageLabels({ save: "saving", backup: "backed_up" })).toEqual(["saving_locally"]);
    expect(storageLabels({ save: "failed", backup: "backed_up" })).toEqual(["save_failed"]);
  });
});
