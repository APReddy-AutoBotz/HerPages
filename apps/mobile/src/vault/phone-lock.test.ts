import { describe, expect, it } from "vitest";
import { opensWithoutACheck } from "./phone-lock";

describe("a notebook that opens without the phone's check", () => {
  it("opens when the phone itself says that no screen lock is set up", () => {
    expect(opensWithoutACheck("ios", "passcode_not_set", true)).toBe(true);
    expect(opensWithoutACheck("android", "not_enrolled", true)).toBe(true);
  });

  it("stays locked when the phone could not say what is set up and then refuses for another reason", () => {
    // An iPhone whose own service fails reads as "nothing set up". Its refusal is then a cancelled question or a fault.
    for (const refusal of ["system_cancel", "app_cancel", "user_cancel", "invalid_context", "not_available", "lockout", "authentication_failed", "user_fallback", "not_enrolled", "unknown: -1000, The operation couldn’t be completed."]) {
      expect(opensWithoutACheck("ios", refusal, true), refusal).toBe(false);
    }
    for (const refusal of ["user_cancel", "app_cancel", "not_available", "lockout", "timeout", "unable_to_process", "no_space", "unknown", "passcode_not_set"]) {
      expect(opensWithoutACheck("android", refusal, true), refusal).toBe(false);
    }
  });

  it("stays locked when the phone's two answers disagree", () => {
    expect(opensWithoutACheck("ios", "passcode_not_set", false)).toBe(false);
    expect(opensWithoutACheck("android", "not_enrolled", false)).toBe(false);
  });

  it("stays locked without a reason, and on a kind of phone it does not know", () => {
    expect(opensWithoutACheck("ios", undefined, true)).toBe(false);
    expect(opensWithoutACheck("android", "", true)).toBe(false);
    expect(opensWithoutACheck("windows", "passcode_not_set", true)).toBe(false);
    expect(opensWithoutACheck("web", "not_enrolled", true)).toBe(false);
  });
});
