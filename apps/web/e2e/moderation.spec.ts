import { expect, test } from "@playwright/test";
import { expectUsable, onPhone, signIn, someone } from "./helpers.js";

test("a report is taken, decided, appealed and looked at again by someone else", async ({ browser }) => {
  const words = "Send me your savings.\n<b>I am the bank.</b>";
  // Letters only: a long number in a name is refused as a possible phone number.
  const alias = `Made-up Rani ${Math.random().toString(36).replace(/[^a-z]/g, "")}`;
  const writer = await onPhone("report", { alias, words, category: "impersonation" });
  const first = await signIn(browser, someone("moderator"), ["moderator"]);
  await first.getByRole("link", { name: "Open the moderators' desk" }).click();
  await expectUsable(first);
  await first.getByRole("link", { name: "Pretending to be someone" }).click();
  // Nothing that was written is shown before somebody takes responsibility.
  await expect(first.getByRole("button", { name: "Take this case" })).toBeVisible();
  await expect(first.getByText("Send me your savings.")).toHaveCount(0);
  const url = new URL(first.url()).pathname;
  await first.getByRole("button", { name: "Take this case" }).click();
  await expect(first.locator(".evidence")).toHaveText(words);
  await expect(first.getByText(`${alias}, the name used in this circle`)).toBeVisible();
  expect(await first.content()).not.toContain(writer);
  await expectUsable(first);

  const second = await signIn(browser, someone("moderator"), ["moderator"]);
  // While one moderator has it, it is not there for another.
  expect((await second.goto(url))?.status()).toBe(404);

  await first.getByRole("button", { name: "Mark for the safeguarding lead" }).click();
  await expect(first.getByText("Marked for the safeguarding lead")).toBeVisible();
  await first.getByLabel(/suspend the person/).check();
  await first.getByLabel("Reason").fill("Pretends to be a bank.");
  await first.getByRole("button", { name: "Save my decision" }).click();
  await expect(first.getByRole("alert").filter({ hasText: "Say for how many days." })).toBeVisible();
  await expect(first.getByLabel("Reason")).toHaveValue("Pretends to be a bank.");
  await first.getByLabel("Days of suspension").fill("30");
  await first.getByRole("button", { name: "Save my decision" }).click();
  await expect(first).toHaveURL(/\/work\/moderation$/);

  await onPhone("appeal", { writer, words: "It was a scene from a play." });
  await first.goto(url);
  await expect(first.getByRole("button", { name: "Take this case" })).toHaveCount(0);
  await second.goto("/work/moderation");
  await expect(second.getByRole("heading", { name: "Asked for a second look" })).toBeVisible();
  await second.goto(url);
  await second.getByRole("button", { name: "Take this case" }).click();
  await expect(second.getByText("It was a scene from a play.")).toBeVisible();
  await expectUsable(second);
  await second.getByLabel("Reason").fill("The words before it make that clear.");
  await second.getByRole("button", { name: "Undo the first decision" }).click();
  await expect(second).toHaveURL(/\/work\/moderation$/);
});

test("a circle is started, opened, paused and closed, and stays out of other people's sight", async ({ browser }) => {
  const page = await signIn(browser, someone("moderator"), ["moderator"]);
  await page.goto("/work/moderation");
  await page.getByRole("link", { name: "Start a circle" }).click();
  await page.getByLabel("Name").fill("Made-up walkers");
  await page.getByLabel("What it is about").fill("Walking, slowly.");
  await page.getByLabel("Rules").fill("Be kind.\nNo photos of people.");
  await expectUsable(page);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Made-up walkers" })).toBeVisible();
  for (const [button, status] of [["Open it", "Open"], ["Pause it", "Paused: people can read, not write"], ["Close it for good", "Closed"]] as const) {
    await page.getByRole("button", { name: button }).click();
    await expect(page.locator(".status")).toHaveText(status);
  }
  await expectUsable(page);

  const other = await signIn(browser, someone("visitor"));
  await expect(other.getByRole("link", { name: "Open the moderators' desk" })).toHaveCount(0);
  for (const path of ["/work/moderation", new URL(page.url()).pathname]) {
    expect((await other.goto(path))?.status()).toBe(404);
  }
});

test("an organization checks a mentor before anyone can ask for one", async ({ browser }) => {
  const owner = await signIn(browser, someone("owner"));
  await owner.getByRole("link", { name: "Register an organization" }).click();
  const name = `Made-up Mentors ${Date.now()}`;
  await owner.getByLabel("Name, as it appears on your website").fill(name);
  await owner.getByRole("button", { name: "Register", exact: true }).click();
  await expect(owner.getByRole("heading", { level: 1, name })).toBeVisible();
  const org = owner.url().split("/").at(-1)!;
  const verifier = await signIn(browser, someone("verifier"), ["org_verifier"]);
  await verifier.goto("/work/editorial");
  await verifier.getByRole("button", { name: `Verify ${name}` }).click();
  await expect(verifier.getByRole("button", { name: `Verify ${name}` })).toHaveCount(0);

  await owner.getByRole("link", { name: "Open mentoring" }).click();
  await owner.getByLabel("Title").fill("Back to paid work");
  await owner.getByLabel("What mentors help with").fill("Finding the first job after years at home.");
  await owner.getByLabel("What mentors never do").fill("No money. No meeting alone.");
  await owner.getByRole("button", { name: "Save" }).click();
  await owner.getByRole("button", { name: "Open Back to paid work" }).click();
  await expect(owner.locator(".status").first()).toHaveText("Open");
  await onPhone("offer", { org, alias: "Made-up Kavya" });
  await onPhone("offer", { org, alias: "Made-up Leela" });
  await owner.reload();
  await expectUsable(owner);
  const leela = owner.getByRole("listitem").filter({ hasText: "Made-up Leela" });
  await leela.getByLabel("Date of the last check").fill("2026-12-01");
  await owner.getByRole("button", { name: "Accept Made-up Leela" }).click();
  await expect(owner.getByRole("alert").filter({ hasText: "Tick the checks" })).toBeVisible();
  await leela.getByLabel("References").check();
  await owner.getByRole("button", { name: "Accept Made-up Leela" }).click();
  await expect(owner.getByText("References, 1 December 2026")).toBeVisible();
  await expectUsable(owner);
  await owner.getByRole("button", { name: "End mentoring by Made-up Leela" }).click();
  await expect(owner.getByText("Made-up Leela")).toHaveCount(0);
});
