import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { box, button, link, tab } from "./helpers";

/** The other side of e2e/service.mts: what a person cannot do in the app itself. */
const HELPER = "http://127.0.0.1:4193";
export const ask = async (path: string) => {
  const answer = await fetch(`${HELPER}${path}`);
  if (!answer.ok) throw new Error(`${path}: ${await answer.text()}`);
  return answer;
};
let made = 0;
export const someone = () => `asha-${process.pid}-${++made}@example.com`;

export async function signIn(page: Page, email: string) {
  await box(page, "Your email").fill(email);
  await button(page, "Send me a code").click();
  await enterCode(page, email);
}
export async function enterCode(page: Page, email: string) {
  await expect(page.getByText(`If ${email} is right, a code is on its way.`)).toBeVisible();
  await box(page, "Code from the email").fill(await (await ask(`/code?email=${encodeURIComponent(email)}`)).text());
  await button(page, "Sign in").click();
}
export async function openAccount(page: Page) {
  await tab(page, "You").click();
  await link(page, "Account and backup").click();
}
export async function noAccessibilityFaults(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}
