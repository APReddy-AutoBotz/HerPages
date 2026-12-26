import AxeBuilder from "@axe-core/playwright";
import { DEMO_ACTIVITIES } from "@herpages/catalog";
import { expect, test, type Page } from "@playwright/test";
import { te } from "../src/copy/te";
import { box, button, link, tab } from "./helpers";

/** What stays in Latin letters: names, and the invented English content of the demo. */
const LATIN = /HerPages|Tele-MANAS|\bAI\b|English|112 India|National Commission for Women|myScheme, Government of India|Department of Empowerment of Persons with Disabilities/g;

async function readsInTelugu(page: Page) {
  const words = (await page.locator("body").innerText()).split("\n").filter((line) => !DEMO_ACTIVITIES.some(({ title }) => title === line));
  expect(words.map((line) => line.replace(LATIN, "")).filter((line) => /[A-Za-z]{2}/.test(line))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  // Text that is taller than its own box would be cut off on a phone.
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[dir=auto]")].filter((el) => el.offsetParent && getComputedStyle(el).overflow === "hidden" && el.scrollWidth > el.clientWidth + 1).map((el) => el.innerText))).toEqual([]);
}
const accessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 160)).join(" | ")}`)).toEqual([]);
};

test("somebody who reads Telugu can set up, write, find help and go back to English", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await link(page, /తెలుగులో చూడండి/).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "te");
  await expect(link(page, te.welcome.help)).toBeInViewport({ ratio: 1 });
  await readsInTelugu(page);
  await accessible(page);

  await link(page, te.welcome.help).click();
  await expect(button(page, new RegExp(te.help.numbers["in-112"]!.name))).toBeVisible();
  await readsInTelugu(page);
  await accessible(page);
  await button(page, new RegExp(te.help.numbers["in-112"]!.name)).click();
  await expect(page.getByRole("dialog")).toContainText(te.help.handoffBody);
  await page.getByRole("dialog").getByRole("button", { name: te.common.cancel }).click();
  await button(page, te.common.back).click();

  await button(page, te.welcome.start).click();
  await expect(page.getByText(te.setup.storage[1]!.body)).toBeVisible();
  await readsInTelugu(page);
  await button(page, te.common.continue).click();
  await page.getByLabel(te.setup.name).fill("ఆశ");
  await page.getByRole("checkbox", { name: te.setup.adult }).click();
  await button(page, te.common.continue).click();
  await readsInTelugu(page);
  await button(page, te.common.continue).click();
  await readsInTelugu(page);
  await button(page, te.setup.create).click();
  await expect(page.getByText("నమస్కారం, ఆశ")).toBeVisible();

  await button(page, te.today.write).click();
  await box(page, te.editor.title).fill("మామిడి చెట్టు");
  await page.getByLabel(te.editor.body).fill("అమ్మమ్మ ఇంటి వెనుక.");
  await readsInTelugu(page);
  await button(page, te.editor.save).click();
  await expect(page.getByRole("heading", { name: "మామిడి చెట్టు" })).toBeVisible();
  await button(page, te.common.back).click();
  await tab(page, te.tabs.pages).click();
  await page.getByLabel(te.pages.search).fill("అమ్మమ్మ");
  await expect(page.getByText("మామిడి చెట్టు").filter({ visible: true }).first()).toBeVisible();
  for (const name of [te.tabs.pages, te.tabs.help, te.tabs.you]) {
    await tab(page, name).click();
    await readsInTelugu(page);
    await accessible(page);
  }

  // The largest letters on a small phone, on the screens where a cut-off word would do harm.
  await link(page, te.you.appearance).click();
  await page.getByRole("radio", { name: te.appearance.sizes.larger }).click();
  await page.setViewportSize({ width: 320, height: 640 });
  await readsInTelugu(page);
  await button(page, te.common.back).click();
  for (const name of [te.you.goals, te.you.routines, te.you.interests, te.you.profile, te.you.privacy]) {
    await link(page, name).click();
    await expect(page.getByRole("heading", { level: 1, name }).filter({ visible: true })).toBeVisible();
    await readsInTelugu(page);
    if (name !== te.you.privacy) await button(page, te.common.back).click();
  }
  await link(page, new RegExp(te.privacy.copies)).click();
  await button(page, te.copies.makeWords).click();
  await expect(page.getByTestId("word-24")).toBeVisible();
  await expect(page.getByText(te.copies.wordsPaper)).toBeVisible();
  // Once back to the start of the screen, once out of it.
  await button(page, te.common.back).click();
  await expect(button(page, te.copies.makeWords)).toBeVisible();
  await button(page, te.common.back).click();
  await button(page, te.privacy.deleteAll).click();
  await expect(page.getByRole("dialog").getByRole("button", { name: te.privacy.deleteAction })).toBeDisabled();
  await page.getByRole("dialog").getByLabel(te.privacy.typeWord).fill(te.privacy.word);
  await expect(page.getByRole("dialog").getByRole("button", { name: te.privacy.deleteAction })).toBeEnabled();
  await page.getByRole("dialog").getByRole("button", { name: te.common.cancel }).click();
  await button(page, te.common.back).click();

  // Locking keeps the language, so that the lock screen and the help numbers stay readable.
  await button(page, te.you.lock).click();
  await expect(button(page, te.unlock.action)).toBeVisible();
  await readsInTelugu(page);
  await button(page, te.unlock.action).click();
  await tab(page, te.tabs.you).click();
  await link(page, te.you.appearance).click();
  await page.getByRole("radio", { name: "English" }).click();
  await button(page, "Back").click();
  await tab(page, "Help").click();
  await expect(page.getByRole("heading", { name: "Women Helpline" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});
