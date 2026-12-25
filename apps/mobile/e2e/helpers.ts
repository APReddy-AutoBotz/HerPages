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
  await button(page, "Create my Pages").click();
  await expect(page.getByText(`Hello, ${name}`)).toBeVisible();
}

export async function openSample(page: Page, label: RegExp) {
  await page.goto("/");
  await link(page, /Look around with sample data/).click();
  await link(page, label).click();
  await expect(tab(page, "Today")).toBeVisible();
}
