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
  await expect(page.getByRole("img", { name: "Your plant, a pot ready for its first leaf" })).toBeVisible();
  await expect(page.getByText("Write your first Page and watch a leaf grow.")).toBeVisible();
  const leaves = plant(page).getByTestId("leaf");
  await expect(leaves).toHaveCount(0);
  await writePage(page, "First salary", "A pressure cooker.");
  await button(page, "Back").click();
  await expect(page.getByRole("img", { name: "Your plant, with 1 leaf" })).toBeVisible();
  await expect(leaves).toHaveCount(1);
  // The newest leaf wears its number and its name on a paper label, and the count stands on the glass.
  await expect(page.getByRole("link", { name: "Newest, leaf 1: First salary" })).toBeVisible();
  await expect(page.getByRole("link", { name: "1 leaf. Open my plant" })).toBeVisible();
  await writePage(page, "The night train", "Shared a blanket.");
  await button(page, "Back").click();
  await expect(page.getByRole("img", { name: "Your plant, with 2 leaves" })).toBeVisible();
  await expect(leaves).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Newest, leaf 2: The night train" })).toBeVisible();
});

test("a new leaf waits until she is back, then opens while she watches", async ({ page }) => {
  await page.clock.install();
  await setUp(page);
  await writePage(page, "First salary", "A pressure cooker.");
  // She reads what she wrote for a while. Her plant is on another screen and must not use that time.
  await page.clock.runFor(4000);
  await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 100));
  await button(page, "Back").click();
  const leaf = plant(page).getByTestId("leaf");
  const width = () => leaf.evaluate((picture) => picture.getBoundingClientRect().width);
  await expect(leaf).toHaveCount(1);
  expect(await width()).toBe(0);
  // It opens with a little spring and is at rest within five seconds, like everything that moves by itself.
  await page.clock.runFor(5000);
  const open = await width();
  expect(open).toBeGreaterThan(50);
  await page.clock.runFor(1000);
  expect(await width()).toBe(open);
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
