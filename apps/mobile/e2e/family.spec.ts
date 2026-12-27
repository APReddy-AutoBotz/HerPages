import { type Browser, expect, type Page, test } from "@playwright/test";
import { ask, noAccessibilityFaults, openAccount, pointCameraAt, signIn, someone } from "./account";
import { addPhoto, box, button, link, setUp, showAndProveWords, tab, writeDownAndProve, writePage } from "./helpers";

/** A daughter's Pages and the handover at 18. Every person is invented; the outside checks are played by the helper. */
const inDialog = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
const back = (page: Page) => button(page, /^Back$/).click();
const at = (path: string, values: Record<string, string>) => ask(`${path}?${new URLSearchParams(values)}`);

async function openFamily(page: Page) {
  await tab(page, "You").click();
  await link(page, "A daughter's Pages").click();
}
async function unlock(page: Page) {
  await button(page, /Unlock/).click();
  await expect(tab(page, "Today")).toBeVisible();
}
async function giveBirthDate(page: Page, day: string, month: string, year: string) {
  await box(page, "Day").fill(day);
  await box(page, "Month").fill(month);
  await box(page, "Year").fill(year);
}
/** An adult who was confirmed as the guardian of one child and has agreed. Returns the child's id. */
async function guardian(page: Page, email: string) {
  // Colours are measured, and a dialog that is still fading has none of its own yet.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setUp(page, "Meera");
  await openFamily(page);
  await button(page, "Go to your account").click();
  await signIn(page, email);
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();
  await back(page);
  await expect(page.getByText(/HerPages has to confirm that you're an adult first/).filter({ visible: true })).toBeVisible();
  await at("/adult", { email });
  await back(page);
  await openFamily(page);
  await button(page, "Ask to be confirmed as a guardian").click();
  await expect(page.getByText(/Your request is waiting/)).toBeVisible();
  const child = await (await at("/guardian", { email })).text();
  await back(page);
  await openFamily(page);
  await link(page, /You're confirmed for a child/).click();
  await expect(page.getByText(/They aren't a secret diary/)).toBeVisible();
  await noAccessibilityFaults(page);
  await button(page, "I'm her guardian and I agree").click();
  return child;
}
async function createPages(page: Page, name: string) {
  await box(page, "What do you call her?").fill(name);
  await giveBirthDate(page, "1", "5", String(new Date().getFullYear() - 12));
  await button(page, "Create her Pages").click();
  await expect(button(page, "Open her Pages")).toBeVisible();
}
/** Her words are proved and her backup saved, from the guardian's own notebook. */
async function backUpHers(page: Page) {
  await button(page, "Make her recovery words").click();
  const words = await showAndProveWords(page);
  await back(page);
  await button(page, "Agree and turn on her backup").click();
  await expect(page.getByText("Backup saved.")).toBeVisible();
  return words.join(" ");
}
async function onNewPhone(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await link(page, /Open my backup/).click();
  await signIn(page, email);
  return page;
}

test("a confirmed guardian keeps a daughter's Pages apart from their own, and can stop", async ({ page }) => {
  const email = someone();
  const sent: string[] = [];
  page.on("request", (request) => sent.push(`${request.url()} ${request.postData() ?? ""}`));
  await guardian(page, email);
  // Somebody who is 18 starts her own.
  await box(page, "What do you call her?").fill("canary-Tara");
  await giveBirthDate(page, "1", "5", "1999");
  await button(page, "Create her Pages").click();
  await expect(page.getByText("She's 18 or older. She can start her own Pages.")).toBeVisible();
  await noAccessibilityFaults(page);
  await createPages(page, "canary-Tara");
  await noAccessibilityFaults(page);

  await button(page, "Open her Pages").click();
  await expect(page.getByText("Hello, canary-Tara")).toBeVisible();
  await expect(page.getByText(/^canary-Tara's Pages. The adult who unlocks this phone can read them/).first()).toBeVisible();
  await noAccessibilityFaults(page);
  await writePage(page, "The river canary", "We counted boats");
  await back(page);
  await tab(page, "You").click();
  await expect(page.getByText(/A child's Pages, kept by her guardian/)).toBeVisible();
  // No account, nobody to write to, and no way into the adult's own Pages.
  await expect(link(page, "Privacy and storage")).toBeVisible();
  for (const name of ["Online with HerPages", "Account and backup", "A daughter's Pages"]) await expect(link(page, name)).toHaveCount(0);
  await link(page, "Privacy and storage").click();
  await expect(page.getByText("The adult who unlocks this phone can read everything here. When she's 18, these Pages become hers.")).toBeVisible();
  await noAccessibilityFaults(page);
  await back(page);
  await link(page, "About you").click();
  await giveBirthDate(page, "2", "5", "1999");
  await button(page, "Save").click();
  await expect(page.getByText("She's 18 or older. She can start her own Pages.")).toBeVisible();
  await back(page);

  await button(page, "Close her Pages").click();
  await unlock(page);
  await expect(page.getByText("Hello, Meera")).toBeVisible();
  await tab(page, "My Pages").click();
  await expect(page.getByText("The river canary")).toHaveCount(0);

  await openFamily(page);
  await expect(link(page, /canary-Tara.*Aged 1[12]\. On this phone/)).toBeVisible();
  await noAccessibilityFaults(page);
  await link(page, /canary-Tara/).click();
  const words = await backUpHers(page);
  // The adult's own backup is another matter: hers isn't taken for it.
  await back(page);
  await back(page);
  await openAccount(page);
  await expect(page.getByText("Backup is locked with your 24 recovery words. Make them first, on paper.")).toBeVisible();
  await back(page);

  // Her Pages were deleted by mistake and come back from her backup.
  await openFamily(page);
  await link(page, /canary-Tara/).click();
  await button(page, "Open her Pages").click();
  await tab(page, "You").click();
  await link(page, "Privacy and storage").click();
  await button(page, "Delete everything").click();
  await expect(page.getByText("Delete her Pages on this phone?")).toBeVisible();
  await page.getByRole("dialog").getByRole("textbox").fill("DELETE");
  await inDialog(page, "Delete everything");
  await unlock(page);
  await openFamily(page);
  await link(page, /canary-Tara.*Not on this phone/).click();
  await box(page, "Your 24 recovery words").fill(words);
  await button(page, "Bring back her Pages").click();
  await button(page, "Open her Pages").click();
  await tab(page, "My Pages").click();
  await expect(link(page, /The river canary/)).toBeVisible();
  await tab(page, "You").click();
  await button(page, "Close her Pages").click();
  await unlock(page);

  const stored = Buffer.from(await (await ask("/stored")).arrayBuffer()).toString("latin1");
  for (const text of [stored, ...sent]) expect(text).not.toMatch(/canary|counted boats/);

  await openFamily(page);
  await link(page, /canary-Tara/).click();
  await button(page, "Stop looking after her Pages").click();
  await noAccessibilityFaults(page);
  await inDialog(page, "Stop looking after her Pages");
  await expect(button(page, "Ask to be confirmed as a guardian")).toBeVisible();
  await expect(page.getByText("canary-Tara")).toHaveCount(0);
});

test("at 18 her Pages close for the guardian and she takes them over on her own phone", async ({ page, browser, context }) => {
  const [email, hers] = [someone(), someone()];
  const child = await guardian(page, email);
  await createPages(page, "Tara");
  await button(page, "Open her Pages").click();
  await writePage(page, "The river", "We counted boats");
  await addPhoto(page, "Three boats");
  await back(page);
  await tab(page, "You").click();
  await button(page, "Close her Pages").click();
  await unlock(page);
  await openFamily(page);
  await link(page, /Tara/).click();
  const oldWords = await backUpHers(page);

  await at("/birthday", { child });
  await back(page);
  await link(page, /Tara/).click();
  await expect(page.getByText(/They are hers now, so you can't open them here any more/)).toBeVisible();
  await expect(page.getByText(/First she opens an account of her own/)).toBeVisible();
  await expect(button(page, "Open her Pages")).toHaveCount(0);
  await expect(button(page, "Hand over her Pages")).toHaveCount(0);
  await noAccessibilityFaults(page);

  // She signs in on her own phone. Before the outside check there is nothing for her.
  const second = await onNewPhone(browser, hers);
  await expect(second.getByText("This account has no backup.")).toBeVisible();
  await at("/adult", { email: hers });
  await at("/is-her", { child, email: hers });
  await second.close();
  const phone = await onNewPhone(browser, hers);
  await expect(phone.getByRole("heading", { name: "Your Pages are waiting for you" })).toBeVisible();
  await noAccessibilityFaults(phone);
  await button(phone, "Agree and continue").click();
  const code = phone.getByRole("img", { name: "The code for the phone that has your Pages" });
  await expect(code).toBeVisible();
  await noAccessibilityFaults(phone);

  await context.grantPermissions(["camera"]);
  await pointCameraAt(code);
  await back(page);
  await link(page, /Tara/).click();
  await button(page, "Hand over her Pages").click();
  await button(page, "Read her code").click();
  await expect(page.getByRole("dialog").getByText("Is this her own phone?")).toBeVisible();
  await inDialog(page, "Hand over");
  await expect(page.getByText(/Her phone is opening her Pages now/)).toBeVisible();

  await expect(phone.getByText("Hello, Tara")).toBeVisible();
  await expect(phone.getByRole("heading", { name: "Make your own recovery words" })).toBeVisible();
  await noAccessibilityFaults(phone);
  await tab(phone, "My Pages").click();
  await link(phone, /The river/).click();
  await expect(phone.getByRole("img", { name: "Three boats" })).toBeVisible();
  await back(phone);

  // No new backup before the words are hers alone.
  await openAccount(phone);
  await expect(button(phone, "Back up now")).toHaveCount(0);
  await button(phone, "Get new recovery words").click();
  await link(phone, /Get new recovery words/).click();
  await writeDownAndProve(phone);
  await back(phone);
  await button(phone, "Back up now").click();
  await expect(phone.getByText("Backup saved.")).toBeVisible();
  await back(phone);
  await tab(phone, "Today").click();
  await expect(phone.getByRole("heading", { name: "Make your own recovery words" })).toHaveCount(0);

  // The words the guardian knew open nothing on another phone of hers.
  const third = await onNewPhone(browser, hers);
  await link(third, /With my 24 recovery words/).click();
  await box(third, "Your 24 recovery words").fill(oldWords);
  await button(third, "Open my backup").click();
  await expect(third.getByText("These words don't open this backup.")).toBeVisible();

  await button(page, "Done").click();
  await expect(page.getByText("She has her Pages. You can delete them from this phone.")).toBeVisible();
  await button(page, "Delete her Pages from this phone").click();
  await inDialog(page, "Delete her Pages from this phone");
  await expect(link(page, /Tara/)).toHaveCount(0);
});

test("the guardian can stop a handover that looks wrong", async ({ page }) => {
  const child = await guardian(page, someone());
  await createPages(page, "Tara");
  await at("/birthday", { child });
  await back(page);
  await link(page, /Tara/).click();
  // Without a backup there is still the encrypted copy.
  await expect(page.getByText(/There is no backup of her Pages/)).toBeVisible();
  await expect(button(page, "Make an encrypted copy for her")).toBeVisible();
  await button(page, "Something is wrong").click();
  await inDialog(page, "Stop the handover");
  await expect(page.getByText(/HerPages has to look at it before it can go on/)).toBeVisible();
});

test("the young adult can stop the handover on her own phone, and is told so again later", async ({ page, browser }) => {
  const [email, hers] = [someone(), someone()];
  const child = await guardian(page, email);
  await createPages(page, "Tara");
  await backUpHers(page);
  await at("/birthday", { child });
  const early = await onNewPhone(browser, hers);
  await expect(early.getByText("This account has no backup.")).toBeVisible();
  await early.close();
  await at("/adult", { email: hers });
  await at("/is-her", { child, email: hers });

  const phone = await onNewPhone(browser, hers);
  await button(phone, "Something is wrong").click();
  await noAccessibilityFaults(phone);
  await inDialog(phone, "Stop the handover");
  const stopped = /The handover of your Pages was stopped/;
  await expect(phone.getByText(stopped)).toBeVisible();
  await expect(button(phone, "Agree and continue")).toHaveCount(0);
  await noAccessibilityFaults(phone);
  await phone.close();
  const later = await onNewPhone(browser, hers);
  await expect(later.getByText(stopped)).toBeVisible();
  await expect(later.getByText("This account has no backup.")).toHaveCount(0);

  await back(page);
  await link(page, /Tara/).click();
  await expect(page.getByText(/HerPages has to look at it before it can go on/)).toBeVisible();
  await expect(button(page, "Hand over her Pages")).toHaveCount(0);
});
