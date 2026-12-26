import { expect, type Page } from "@playwright/test";

export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).filter({ visible: true });
export const link = (page: Page, name: string | RegExp) => page.getByRole("link", { name }).filter({ visible: true });
export const tab = (page: Page, name: string) => page.getByRole("tab", { name });
export const box = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true }).filter({ visible: true });

export async function setUp(page: Page, name = "Asha") {
  await page.goto("/");
  await button(page, "Start my own Pages").click();
  await button(page, "Continue").click();
  await page.getByLabel("What should we call you?").fill(name);
  await page.getByRole("checkbox", { name: "I'm 18 or older" }).click();
  await button(page, "Continue").click();
  await expect(page.getByRole("heading", { name: "What matters most to you now?" })).toBeVisible();
  await button(page, "Continue").click();
  await button(page, "Create my Pages").click();
  await expect(page.getByText(`Hello, ${name}`)).toBeVisible();
}

export async function openSample(page: Page, label: RegExp) {
  await page.goto("/");
  await link(page, /Look around with sample data/).click();
  await link(page, label).click();
  await expect(tab(page, "Today")).toBeVisible();
}

/** A 2x2 red PNG, large enough for a browser to redraw. */
const PHOTO = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==", "base64");

export async function writePage(page: Page, title: string, body: string) {
  await button(page, "Write a Page").click();
  await box(page, "Title").fill(title);
  await page.getByLabel("Write here").fill(body);
  await button(page, "Save Page").click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

export async function addPhoto(page: Page, description: string) {
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Add a photo").click();
  await (await chooser).setFiles({ name: "terrace.png", mimeType: "image/png", buffer: PHOTO });
  await page.getByRole("dialog").getByLabel("Describe this photo").last().fill(description);
  await button(page, "Add to this Page").click();
  await expect(page.getByRole("img", { name: description })).toBeVisible();
}

export async function makeWords(page: Page): Promise<string[]> {
  await tab(page, "You").click();
  await link(page, "Privacy and storage").click();
  await link(page, /Encrypted copy/).click();
  return showAndProveWords(page);
}

/** From the screen that offers to make them. */
export async function showAndProveWords(page: Page): Promise<string[]> {
  await button(page, "Show my words").click();
  return writeDownAndProve(page);
}
export async function writeDownAndProve(page: Page): Promise<string[]> {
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
