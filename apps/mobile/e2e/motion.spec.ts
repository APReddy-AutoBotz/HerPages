import { expect, test, type Page } from "@playwright/test";
import { button, setUp, tab, writePage } from "./helpers";

const plant = (page: Page) => page.getByTestId("plant").filter({ visible: true }).first();

/** Counts how often the page asks to be drawn again. */
async function countFrames(page: Page) {
  await page.addInitScript(() => {
    const ask = window.requestAnimationFrame.bind(window);
    (window as unknown as { frames: number }).frames = 0;
    window.requestAnimationFrame = (step) => {
      (window as unknown as { frames: number }).frames++;
      return ask(step);
    };
  });
  return () => page.evaluate(() => (window as unknown as { frames: number }).frames);
}

test("the plant grows in when the app is opened and is at rest within five seconds", async ({ page }) => {
  const frames = await countFrames(page);
  await page.goto("/");
  await expect(plant(page)).toBeVisible();
  const early = await frames();
  await expect.poll(frames).toBeGreaterThan(early + 5);
  await page.waitForTimeout(5000);
  const rested = await frames();
  await page.waitForTimeout(600);
  expect(await frames()).toBe(rested);
});

test("each Page adds a leaf, and says so to someone who cannot see it", async ({ page }) => {
  await setUp(page);
  await expect(page.getByRole("img", { name: "Your plant, a seedling in a pot" })).toBeVisible();
  await expect(page.getByText("Write your first Page and watch a leaf grow.")).toBeVisible();
  const pictures = () => plant(page).locator("img").count();
  const seedling = await pictures();
  await writePage(page, "First salary", "A pressure cooker.");
  await button(page, "Back").click();
  await expect(page.getByRole("img", { name: "Your plant, with one leaf for your Page" })).toBeVisible();
  expect(await pictures()).toBe(seedling + 1);
  await writePage(page, "The night train", "Shared a blanket.");
  await button(page, "Back").click();
  await expect(page.getByRole("img", { name: "Your plant, grown from 2 Pages" })).toBeVisible();
  expect(await pictures()).toBe(seedling + 2);
});

test("the plant stands still for someone who asked for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setUp(page);
  await expect(plant(page)).toBeVisible();
  await expect.poll(() => plant(page).locator("img").evaluateAll((all) => all.every((img) => (img as HTMLImageElement).complete))).toBe(true);
  await page.waitForTimeout(300);
  const picture = await plant(page).screenshot();
  await page.waitForTimeout(700);
  expect((await plant(page).screenshot()).equals(picture)).toBe(true);
  await tab(page, "You").click();
  await expect(page.getByText("You are viewing: Your own Pages")).toBeVisible();
});
