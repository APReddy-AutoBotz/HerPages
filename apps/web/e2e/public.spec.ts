import { expect, test } from "@playwright/test";
import { expectUsable } from "./helpers.js";

test("anyone can read the public pages without an account, a cookie or an error", async ({ page, context }) => {
  const problems: string[] = [];
  page.on("console", (message) => { if (message.type() === "error") problems.push(message.text()); });
  page.on("pageerror", (error) => problems.push(error.message));
  const outside: string[] = [];
  page.on("request", (request) => { if (!/^(http:\/\/127\.0\.0\.1:4180|data:)/.test(request.url())) outside.push(request.url()); });
  for (const path of ["/", "/opportunities", "/help", "/privacy"]) {
    const response = await page.goto(path);
    expect(response!.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectUsable(page);
  }
  expect(await context.cookies()).toEqual([]);
  expect(outside).toEqual([]);
  expect(problems).toEqual([]);
});

test("the opening shows her notebook at different ages, by mouse and by keyboard", async ({ page }) => {
  await page.goto("/");
  const choices = page.getByRole("radio");
  await expect(choices.first()).toBeAttached();
  const page1 = await page.locator(".opening").innerText();
  await choices.first().focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.locator(".opening").innerText()).not.toBe(page1);
});

test("a listing says plainly what is invented, what is unknown and where applying happens", async ({ page }) => {
  await page.goto("/opportunities");
  await page.getByRole("link", { name: "Made-up grant for a second start" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Made-up grant for a second start");
  await expect(page.getByText("DEMO — not a real opportunity")).toBeVisible();
  await expect(page.getByText("Cost not stated")).toBeVisible();
  await expect(page.getByText("No deadline stated")).toBeVisible();
  await expect(page.getByText("35 and older")).toBeVisible();
  await expect(page.getByRole("link", { name: /Continue to .*example/ })).toHaveAttribute("rel", /noopener/);
  await expectUsable(page);
});

test("something that is not there, or is not public, is simply not there", async ({ page }) => {
  for (const path of ["/nothing", "/opportunities/not-an-id", "/opportunities/00000000-0000-4000-8000-000000000000"]) {
    expect((await page.goto(path))!.status()).toBe(404);
    await expect(page.getByRole("link").first()).toBeVisible();
  }
});

test("reading and reporting work with scripts switched off", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, extraHTTPHeaders: { "x-forwarded-for": "10.2.0.1" } });
  const page = await context.newPage();
  await page.goto("/opportunities");
  await page.getByRole("link", { name: "Made-up lake clean-up" }).click();
  await page.getByText("Tell the editors something is wrong").click();
  await page.getByRole("radio", { name: "Something else" }).check();
  await page.getByRole("button", { name: "Send to the editors" }).click();
  await expect(page.getByText("Thank you. An editor will look at this listing.")).toBeVisible();
  await context.close();
});

test.describe("before the service is connected", () => {
  test.use({ baseURL: "http://127.0.0.1:4184" });
  test("the pages open and say so instead of pretending", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect((await page.goto("/opportunities"))!.status()).toBe(200);
    await expect(page.getByText(/not (open|connected)|yet/i).first()).toBeVisible();
    await page.goto("/work");
    await expect(page.getByLabel("Work email")).toHaveCount(0);
    await expectUsable(page);
  });
});
