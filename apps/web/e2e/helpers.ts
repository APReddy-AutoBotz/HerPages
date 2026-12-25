import AxeBuilder from "@axe-core/playwright";
import { type Browser, expect, type Page } from "@playwright/test";
import { authenticatorCode } from "./sign-in-stand-in.js";

const HELPER = "http://127.0.0.1:4183";
const secrets = new Map<string, string>();
let made = 0;
/** Accounts are never shared between tests, so tests can run side by side. */
export const someone = (name: string) => `${name}-${process.pid}-${++made}@example.com`;

async function ask(path: string) {
  const answer = await fetch(`${HELPER}${path}`);
  const text = await answer.text();
  if (!answer.ok) throw new Error(`${path} was refused: ${text}`);
  return text;
}
export const applyTo = (program: string) => ask(`/apply?program=${program}`);

/** What members do on their phones. The website has no pages for it. */
export const onPhone = (what: "report" | "offer" | "appeal", details: Record<string, string>) => ask(`/${what}?${new URLSearchParams(details)}`);

export async function enterEmailCode(page: Page, email: string) {
  await page.goto("/work");
  await expect(page).toHaveURL(/\/work\/sign-in/);
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByLabel("Code from the email").fill(await ask(`/code?email=${encodeURIComponent(email)}`));
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Signs in the way a person does: a code from the email, then an authenticator app. */
export async function signIn(browser: Browser, email: string, roles: string[] = []): Promise<Page> {
  await ask(`/person?email=${encodeURIComponent(email)}${roles.map((role) => `&role=${role}`).join("")}`);
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.1.${process.pid % 250}.${++made % 250}` } });
  const page = await context.newPage();
  await enterEmailCode(page, email);
  await expect(page).toHaveURL(/\/work\/second-step/);
  if (!secrets.has(email)) {
    await page.getByRole("button", { name: "Set it up" }).click();
    secrets.set(email, (await page.locator("p.code").innerText()).trim());
  }
  await page.getByLabel("Six-digit code from the app").fill(authenticatorCode(secrets.get(email)!));
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Workspace" })).toBeVisible();
  return page;
}

/** No accessibility rule broken, in both colour schemes, and nothing wider than a small phone. */
export async function expectUsable(page: Page) {
  // Next puts the new title in just after the new page. A title that never comes still fails here.
  await expect(page).toHaveTitle(/HerPages/);
  const size = page.viewportSize()!;
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${page.url()} ${colorScheme}`).toEqual([]);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width(), `${page.url()} at 320 pixels`).toBeLessThanOrEqual(320);
  // Every computer brings its own letters. These are the widest common ones.
  const letters = (font: string) => page.evaluate((f) => { document.documentElement.style.fontFamily = f; }, font);
  await letters("Verdana, 'DejaVu Sans'");
  expect(await width(), `${page.url()} at 320 pixels with wide letters`).toBeLessThanOrEqual(320);
  await letters("");
  await page.setViewportSize(size);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: null });
}
