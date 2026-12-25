import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { addPhoto, box, button, link, makeWords, setUp, tab, writePage } from "./helpers";

async function chooseCopy(page: Page, path: string) {
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Choose the file").click();
  await (await chooser).setFiles(path);
}

test("a photo is added, described and removed", async ({ page }) => {
  await setUp(page);
  await writePage(page, "Terrace", "Morning light");
  await addPhoto(page, "A red terrace");
  await button(page, "Remove: A red terrace").click();
  await button(page, "Remove photo").click();
  await expect(page.getByRole("img", { name: "A red terrace" })).toHaveCount(0);
});

test("a copy made on one device opens on another with the written words", async ({ page, browser }, testInfo) => {
  await setUp(page);
  await writePage(page, "The night train", "canary-9f3a and an orange");
  await addPhoto(page, "Station lamps");
  await button(page, "Back").click();
  const words = await makeWords(page);
  await button(page, "Make a copy").click();
  await expect(page.getByText("The copy is ready: 1 Page, 1 photo.")).toBeVisible();
  const download = page.waitForEvent("download");
  await button(page, "Download the copy").click();
  const path = testInfo.outputPath("copy.herpages");
  await (await download).saveAs(path);
  const text = await readFile(path, "utf8");
  expect(text).toContain("24 recovery words");
  expect(text).not.toMatch(/canary|night train|Asha|Station/);

  // Checking changes nothing and accepts numbered words.
  await link(page, /Check a copy/).click();
  await chooseCopy(page, path);
  await page.getByLabel("Your 24 recovery words").fill(words.map((word, i) => `${i + 1}. ${word}`).join("\n"));
  await button(page, "Check a copy").click();
  await expect(page.getByText(/This copy opens.*1 Page and 1 photo/)).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto("/");
  await link(other, /Open a saved copy/).click();
  await button(other, "Open the copy").click();
  await expect(other.getByText("Choose the file first.")).toBeVisible();
  await chooseCopy(other, path);
  const typed = other.getByLabel("Your 24 recovery words");
  await typed.fill(words.slice(0, 23).join(" "));
  await button(other, "Open the copy").click();
  await expect(other.getByText("That's 23 words. There should be 24.")).toBeVisible();
  await typed.fill(words.join(" "));
  await button(other, "Open the copy").click();
  await expect(other.getByText("Hello, Asha")).toBeVisible();
  await tab(other, "My Pages").click();
  await link(other, /The night train/).click();
  await expect(other.getByRole("img", { name: "Station lamps" })).toBeVisible();
});

test("a damaged or unrelated file is refused and leaves nothing behind", async ({ page }, testInfo) => {
  await page.goto("/");
  await link(page, /Open a saved copy/).click();
  const path = testInfo.outputPath("notes.txt");
  await (await import("node:fs/promises")).writeFile(path, "shopping list");
  await chooseCopy(page, path);
  await page.getByLabel("Your 24 recovery words").fill(`${"abandon ".repeat(23)}art`);
  await button(page, "Open the copy").click();
  await expect(page.getByText("This file isn't a HerPages copy.")).toBeVisible();
  await button(page, "Back").click();
  await expect(button(page, "Start my own Pages")).toBeVisible();
});
