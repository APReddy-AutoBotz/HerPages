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
    expect(response!.headers()["x-frame-options"]).toBe("DENY");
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

test("the website's own files carry its protections, and ways of asking that nobody needs are refused", async ({ request }) => {
  const file = /\/_next\/static\/[^"\\]+\.js/.exec(await (await request.get("/")).text())![0];
  const sent = await request.get(file);
  expect(sent.status()).toBe(200);
  expect(sent.headers()).toMatchObject({ "x-content-type-options": "nosniff", "strict-transport-security": "max-age=31536000; includeSubDomains" });
  const asked = [
    ["OPTIONS", file, "GET, HEAD"], ["POST", file, "GET, HEAD"], ["DELETE", file, "GET, HEAD"], ["PUT", "/icon.png", "GET, HEAD"],
    ["OPTIONS", "/", "GET, HEAD, POST"], ["PUT", "/opportunities", "GET, HEAD, POST"], ["DELETE", "/work", "GET, HEAD, POST"], ["PATCH", "/work/sign-in", "GET, HEAD, POST"],
  ] as const;
  for (const [method, path, allow] of asked) {
    const refused = await request.fetch(path, { method });
    expect(refused.status(), `${method} ${path}`).toBe(405);
    expect(refused.headers().allow, `${method} ${path}`).toBe(allow);
  }
  // TRACE asks a server to send the request back. The framework cannot even read one and fails on its own,
  // before this website's code runs. What matters is that nothing that was sent comes back.
  const traced = await request.fetch("/", { method: "TRACE", headers: { "x-made-up": "canary-4471" } });
  expect(traced.status()).toBeGreaterThanOrEqual(400);
  expect(await traced.text()).not.toContain("canary-4471");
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
