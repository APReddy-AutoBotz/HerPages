import { describe, expect, it } from "vitest";
import { closeNotebook } from "./close";

describe("closing her notebook", () => {
  it("takes her screens away first, then closes everything that is open, then settles", async () => {
    const happened: string[] = [];
    await closeNotebook(
      () => happened.push("her screens are gone"),
      [async () => void happened.push("the children's Pages are closed"), async () => void happened.push("her notebook is closed")],
      async () => void happened.push("settled"),
    );
    expect(happened).toEqual(["her screens are gone", "the children's Pages are closed", "her notebook is closed", "settled"]);
  });

  it("takes her screens away before anything has had time to close", async () => {
    const happened: string[] = [];
    const closing = closeNotebook(
      () => happened.push("her screens are gone"),
      [() => new Promise((done) => setTimeout(done, 5)).then(() => void happened.push("closed"))],
      async () => undefined,
    );
    expect(happened).toEqual(["her screens are gone"]);
    await closing;
    expect(happened).toEqual(["her screens are gone", "closed"]);
  });

  it("closes her notebook and settles even if what comes before it cannot be closed, and then says so", async () => {
    const happened: string[] = [];
    const closing = closeNotebook(
      () => happened.push("her screens are gone"),
      [async () => { throw new Error("the children's Pages would not close"); }, async () => void happened.push("her notebook is closed")],
      async () => void happened.push("settled"),
    );
    await expect(closing).rejects.toThrow("the children's Pages would not close");
    expect(happened).toEqual(["her screens are gone", "her notebook is closed", "settled"]);
  });

  it("settles even if her notebook cannot be closed, and says what failed first", async () => {
    const happened: string[] = [];
    const closing = closeNotebook(
      () => undefined,
      [async () => { throw new Error("first"); }, async () => { throw new Error("second"); }],
      async () => void happened.push("settled"),
    );
    await expect(closing).rejects.toThrow("first");
    expect(happened).toEqual(["settled"]);
  });
});
