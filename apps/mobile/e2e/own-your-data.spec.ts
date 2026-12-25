import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { box, button, link, setUp, tab } from "./helpers";

/** A 2x2 red PNG, large enough for a browser to redraw. */
const PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==", "base64");

async function writePage(page: Page, title: string, body: string) {
  await button(page, "Write a Page").click();
  await box(page, "Title").fill(title);
  await page.getByLabel("Write here").fill(body);
  await button(page, "Save Page").click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

async function addPhoto(page: Page, description: string) {
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Add a photo").click();
  await (await chooser).setFiles({ name: "terrace.png", mimeType: "image/png", buffer: PHOTO });
  await page.getByRole("dialog").getByLabel("Describe this photo").last().fill(description);
  await button(page, "Add to this Page").click();
  await expect(page.getByRole("img", { name: description })).toBeVisible();
}

async function makeWords(page: Page): Promise<string[]> {
  await tab(page, "You").click();
  await link(page, "Privacy and storage").click();
  await link(page, /Encrypted copy/).click();
  await button(page, "Show my words").click();
  const words = await Promise.all(Array.from({ length: 24 }, (_, i) => page.getByTestId(`word-${i + 1}`).innerText()));
  await button(page, "I've written them down").click();
  const asked = page.getByRole("textbox", { name: /^Word \d+$/ });
  await expect(asked).toHaveCount(3);
  await button(page, "Check words").click();
  await expect(page.getByText("One of those doesn't match.")).toBeVisible();
  for (const field of await asked.all()) {
    const position = Number((await field.getAttribute("aria-label"))?.replace("Word ", ""));
    await field.fill(words[position - 1]!);
  }
  await button(page, "Check words").click();
  await expect(page.getByText(/Your recovery words were checked on/)).toBeVisible();
  return words;
}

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
