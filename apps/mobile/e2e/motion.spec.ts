import { expect, test, type Page } from "@playwright/test";
import { button, setUp, tab, writePage } from "./helpers";

/** Paints with the processor, so the moving ink is tested where there is no graphics card. */
const PAINTS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
test.use({ launchOptions: { args: PAINTS } });

const cover = (page: Page) => page.locator("[data-marble]").filter({ visible: true }).first();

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

/** How long this device takes to finish a picture, whatever the computer running the test can do. */
const paintsIn = (page: Page, milliseconds: number) =>
  page.addInitScript((wait) => {
    WebGL2RenderingContext.prototype.readPixels = () => {
      for (const until = performance.now() + wait; performance.now() < until; );
    };
  }, milliseconds);

test.describe("the marbled cover", () => {
  test("moves when it is opened, comes to rest within five seconds, and wakes under a finger", async ({ page }) => {
    await paintsIn(page, 0);
    const frames = await countFrames(page);
    await page.goto("/");
    await expect(cover(page)).toHaveAttribute("data-marble", "moving");
    const early = await frames();
    await expect.poll(frames).toBeGreaterThan(early + 5);
    await page.waitForTimeout(5500);
    const rested = await frames();
    await page.waitForTimeout(600);
    expect(await frames()).toBe(rested);
    await page.mouse.move(100, 160);
    await page.mouse.move(260, 180, { steps: 6 });
    await expect.poll(frames).toBeGreaterThan(rested + 3);
  });

  test("rests at once on a device too slow to move it", async ({ page }) => {
    await paintsIn(page, 120);
    const frames = await countFrames(page);
    await page.goto("/");
    await expect(cover(page)).toHaveAttribute("data-marble", "moving");
    await page.waitForTimeout(2500);
    const rested = await frames();
    await page.waitForTimeout(600);
    expect(await frames()).toBe(rested);
    await button(page, "Start my own Pages").click();
    await expect(page.getByText("Step 1 of 3")).toBeVisible();
  });

  test("stays still for someone who asked for less motion, and so does the book", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setUp(page);
    await expect(cover(page)).toHaveAttribute("data-marble", "moving");
    const picture = await cover(page).screenshot();
    await page.waitForTimeout(700);
    expect((await cover(page).screenshot()).equals(picture)).toBe(true);
  });

  test("a finger along the edges names a Page, and a press opens it", async ({ page }) => {
    await setUp(page);
    await writePage(page, "First salary", "A pressure cooker.");
    await button(page, "Back").click();
    await writePage(page, "The night train", "Shared a blanket.");
    await button(page, "Back").click();
    // Today is already behind the Page. A finger reaches it only once the Page is gone.
    await expect(button(page, "Edit")).toHaveCount(0);
    const edges = page.getByRole("img", { name: "Your book, 2 Pages thick" }).filter({ visible: true });
    // Waiting for a button behind the closing Page, the test's own mouse may have scrolled Today.
    await edges.evaluate((element) => element.scrollIntoView({ block: "center" }));
    const place = (await edges.boundingBox())!;
    await page.mouse.move(30, place.y + 4);
    await page.mouse.down();
    await expect(page.getByRole("link", { name: /First salary/ }).filter({ visible: true }).first()).toBeVisible();
    await page.mouse.move(place.width - 30, place.y + 4, { steps: 8 });
    await page.mouse.up();
    await page.getByRole("link", { name: /The night train/ }).filter({ visible: true }).first().click();
    await expect(page.getByRole("heading", { name: "The night train" })).toBeVisible();
  });
});

test("without a way to paint, the still paper is shown and everything works", async ({ page }) => {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : real.call(this, kind, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await setUp(page);
  await expect(cover(page)).toHaveAttribute("data-marble", "still");
  await expect(cover(page).locator("img").first()).toBeVisible();
  await tab(page, "You").click();
  await expect(page.getByText("You are viewing: Your own Pages")).toBeVisible();
});
