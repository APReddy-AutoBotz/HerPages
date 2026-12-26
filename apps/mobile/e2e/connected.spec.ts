import { readFile, writeFile } from "node:fs/promises";
import { type Browser, expect, type Locator, type Page, test } from "@playwright/test";
import { ask, enterCode, noAccessibilityFaults, openAccount, signIn, someone } from "./account";
import { CAMERA } from "./camera";
import { addPhoto, box, button, link, openSample, setUp, showAndProveWords, tab, writePage } from "./helpers";

/** The account and backup screens against the real API and database. Only the email and the age check are played. */
/** Signed in, an adult, with recovery words and backup on. */
async function withBackup(page: Page, email: string) {
  await setUp(page);
  await writePage(page, "The night train", "canary-7c1d and an orange");
  await addPhoto(page, "Station lamps");
  await button(page, "Back").click();
  await openAccount(page);
  await signIn(page, email);
  await expect(page.getByText(/HerPages has to confirm that you're an adult first/)).toBeVisible();
  await ask(`/adult?email=${encodeURIComponent(email)}`);
  await button(page, "Back").click();
  await link(page, "Account and backup").click();
  await button(page, "Go to recovery words").click();
  const words = await showAndProveWords(page);
  await button(page, "Back").click();
  await button(page, "Agree and turn on backup").click();
  await expect(page.getByText("Backup saved.")).toBeVisible();
  return words.join(" ");
}
async function backUp(page: Page) {
  await button(page, "Back up now").click();
  await expect(page.getByText("Backup saved.")).toBeVisible();
}
async function signedInElsewhere(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/");
  await link(page, /Open my backup/).click();
  await signIn(page, email);
  return page;
}
/** Holds the other phone's screen in front of this one's camera. */
async function pointCameraAt(shown: Locator) {
  const picture = await shown.page().context().newPage();
  await picture.setViewportSize({ width: 640, height: 480 });
  await picture.setContent(`<body style="margin:0;display:grid;place-items:center;height:480px;background:#777"><img src="data:image/png;base64,${(await shown.screenshot()).toString("base64")}" style="height:400px">`);
  const frame = await picture.screenshot({ type: "jpeg", quality: 95 });
  await writeFile(CAMERA, Buffer.concat(Array.from({ length: 5 }, () => frame)));
  await picture.close();
}
async function newPhone(browser: Browser, email: string, words: string) {
  const page = await signedInElsewhere(browser, email);
  await link(page, /With my 24 recovery words/).click();
  await box(page, "Your 24 recovery words").fill(words);
  await button(page, "Open my backup").click();
  return page;
}
test("backup is turned on, saved and opened on a new phone with the written words", async ({ page, browser }) => {
  const email = someone();
  const sent: string[] = [];
  page.on("request", (request) => sent.push(`${request.url()} ${request.postData() ?? ""}`));
  const words = await withBackup(page, email);
  await noAccessibilityFaults(page);
  await expect(page.getByText(/^Last backup: /)).toBeVisible();

  const stored = Buffer.from(await (await ask("/stored")).arrayBuffer()).toString("latin1");
  expect(stored.length).toBeGreaterThan(1000);
  for (const text of [stored, ...sent]) expect(text).not.toMatch(/canary|night train|Station lamps/);
  for (const text of sent) expect(text).not.toContain(words.split(" ").slice(0, 3).join(" "));

  // Somebody else's words open nothing, and leave nothing behind.
  const second = await newPhone(browser, email, "abandon ".repeat(23) + "art");
  await expect(second.getByText("These words don't open this backup.")).toBeVisible();
  await noAccessibilityFaults(second);
  await box(second, "Your 24 recovery words").fill(words);
  await button(second, "Open my backup").click();
  await expect(second.getByText("Hello, Asha")).toBeVisible();
  await tab(second, "My Pages").click();
  await link(second, /The night train/).click();
  await expect(second.getByRole("main").getByText("canary-7c1d and an orange").last()).toBeVisible();
  await expect(second.getByRole("img", { name: "Station lamps" })).toBeVisible();

  // Both phones write. The later one is asked, and nothing is overwritten silently.
  await button(second, "Back").click();
  await openAccount(second);
  await backUp(second);
  await button(page, "Back up now").click();
  await expect(page.getByText(/Another phone saved a newer backup/)).toBeVisible();
  await button(page, "Save this phone's Pages as the newest").click();
  await expect(page.getByText("Backup saved.")).toBeVisible();
  await expect(page.getByText("Another phone", { exact: true })).toBeVisible();
});

test("a phone she trusts approves a new one by its code, without the words", async ({ page, browser, context }) => {
  const email = someone();
  await withBackup(page, email);
  const second = await signedInElsewhere(browser, email);
  const sent: string[] = [];
  second.on("request", (request) => sent.push(`${request.url()} ${request.postData() ?? ""}`));
  await noAccessibilityFaults(second);
  await link(second, /With my other phone/).click();
  const code = second.getByRole("img", { name: "The code for your other phone" });
  await expect(code).toBeVisible();
  await noAccessibilityFaults(second);

  // Without the camera she is told what else she can do.
  await pointCameraAt(second.getByText("Waiting for your other phone"));
  await button(page, "Add a new phone").click();
  await noAccessibilityFaults(page);
  await button(page, "Read the code").click();
  await expect(page.getByText(/HerPages may not use the camera/)).toBeVisible();
  await context.grantPermissions(["camera"]);

  await button(page, "Read another code").click();
  await expect(page.getByText("Hold the camera over the code on your new phone.")).toBeVisible();
  await button(page, "Cancel").click();

  await pointCameraAt(code);
  await button(page, "Read the code").click();
  const asked = page.getByRole("dialog");
  await expect(asked.getByText("Is this your own new phone?")).toBeVisible();
  await noAccessibilityFaults(page);
  // Nothing is passed on until she says so.
  await expect(second.getByText("Waiting for your other phone")).toBeVisible();
  await asked.getByRole("button", { name: "Approve this phone" }).click();
  await expect(page.getByText(/Your new phone is opening your backup now/)).toBeVisible();

  await expect(second.getByText("Hello, Asha")).toBeVisible();
  await tab(second, "My Pages").click();
  await link(second, /The night train/).click();
  await expect(second.getByRole("img", { name: "Station lamps" })).toBeVisible();
  await button(second, "Back").click();
  await openAccount(second);
  await backUp(second);
  expect(sent.length).toBeGreaterThan(5);
  // What only the two screens know never goes through the service.
  for (const text of sent) expect(text).not.toMatch(/HP1\.|canary/);

  // A code left on a table stops working.
  const third = await signedInElsewhere(browser, email);
  await third.clock.install();
  await link(third, /With my other phone/).click();
  await expect(third.getByRole("img", { name: "The code for your other phone" })).toBeVisible();
  await third.clock.runFor("05:10");
  await expect(third.getByText("The code is too old now.")).toBeVisible();
  await button(third, "Back").click();
  await expect(link(third, /With my 24 recovery words/)).toBeVisible();
});

test("mistakes are explained and her Pages stay when the connection is gone", async ({ page, context }) => {
  const email = someone();
  await setUp(page);
  await openAccount(page);
  await button(page, "Send me a code").click();
  await expect(page.getByText(/Enter an email address/)).toBeVisible();
  await box(page, "Your email").fill(`  ${email} `);
  await context.setOffline(true);
  await button(page, "Send me a code").click();
  await expect(page.getByText(/HerPages can't be reached/)).toBeVisible();
  await context.setOffline(false);
  await button(page, "Send me a code").click();
  await button(page, "Sign in").click();
  await expect(page.getByText("Type the code from the email.")).toBeVisible();
  await box(page, "Code from the email").fill("1");
  await button(page, "Sign in").click();
  await expect(page.getByText(/That code is not right/)).toBeVisible();
  await enterCode(page, email);
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

  await context.setOffline(true);
  await button(page, "Back").click();
  await link(page, "Account and backup").click();
  await expect(page.getByText(/HerPages can't be reached/)).toBeVisible();
  await context.setOffline(false);
  await button(page, "Try again").click();
  await expect(page.getByText(/HerPages has to confirm that you're an adult first/)).toBeVisible();
});

test("she can save what is held about her, stop backup and leave", async ({ page }, testInfo) => {
  const email = someone();
  await withBackup(page, email);

  const download = page.waitForEvent("download");
  await button(page, "Save what HerPages holds about me").click();
  const path = testInfo.outputPath("account.json");
  await (await download).saveAs(path);
  const held = await readFile(path, "utf8");
  expect(JSON.parse(held)).toHaveProperty("account");
  expect(held).not.toMatch(/canary|night train/);

  await button(page, "Turn off and erase backups").click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn off and erase backups" }).click();
  await expect(button(page, "Agree and turn on backup")).toBeVisible();
  await button(page, "Agree and turn on backup").click();
  await expect(page.getByText(/still being finished/)).toBeVisible();
  await ask(`/erase?email=${encodeURIComponent(email)}`);
  await button(page, "Agree and turn on backup").click();
  await expect(page.getByText("Backup saved.")).toBeVisible();

  await button(page, "Remove: This phone").click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(box(page, "Your email")).toHaveValue(email);
  // Tokens count in whole seconds, and one from the second she was signed out in is refused.
  await page.waitForTimeout(1100);
  await signIn(page, email);
  await button(page, "Delete my account").click();
  await page.getByRole("dialog").getByRole("textbox").fill("delete");
  await page.getByRole("dialog").getByRole("button", { name: "Delete my account" }).click();
  await expect(box(page, "Your email")).toHaveValue("");
  await button(page, "Back").click();
  await tab(page, "My Pages").click();
  await expect(link(page, /The night train/)).toBeVisible();
});

test("a backup that was cut off is made the next time she opens the app", async ({ page, context }) => {
  const email = someone();
  await withBackup(page, email);
  await button(page, "Turn off and erase backups").click();
  await page.getByRole("dialog").getByRole("button", { name: "Turn off and erase backups" }).click();
  await expect(button(page, "Agree and turn on backup")).toBeVisible();
  await ask(`/erase?email=${encodeURIComponent(email)}`);
  await context.route("**/snapshots", (route) => route.abort());
  await button(page, "Agree and turn on backup").click();
  await expect(page.getByText(/HerPages can't be reached/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Backup is on. Nothing has been saved yet.")).toBeVisible();
  await context.unroute("**/snapshots");

  await button(page, /^Back$/).click();
  await button(page, "Lock my Pages").click();
  await button(page, /Unlock/).click();
  await openAccount(page);
  await expect(page.getByText(/^Last backup: /)).toBeVisible();
});

test("samples have no account", async ({ page }) => {
  await openSample(page, /forty-four/);
  await tab(page, "You").click();
  await expect(link(page, "Privacy and storage")).toBeVisible();
  await expect(link(page, "Account and backup")).toHaveCount(0);
});
