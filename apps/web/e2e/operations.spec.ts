import { expect, test } from "@playwright/test";
import { expectUsable, signIn, someone } from "./helpers.js";

test("the person on duty sees counts and can stop a feature, and nobody else gets in", async ({ browser }) => {
  const page = await signIn(browser, someone("duty"), ["operations"]);
  await page.getByRole("link", { name: "Open operations" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Operations" })).toBeVisible();
  // The demo runs no worker, so the page has to say that first.
  await expect(page.getByText(/The background worker is not running/)).toBeVisible();
  expect(await page.locator("main").innerText()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  await expectUsable(page);
  await page.getByText("Stop the AI helper").first().click();
  await page.getByLabel("Reason").last().selectOption("supplier_change");
  await expectUsable(page);
  await page.getByRole("button", { name: "Stop the AI helper" }).click();
  await expect(page.getByText("$0.00 of $0.00")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop the AI helper" })).toHaveCount(0);

  const other = await signIn(browser, someone("editor"), ["editor"]);
  await expect(other.getByRole("link", { name: "Open operations" })).toHaveCount(0);
  expect((await other.goto("/work/operations"))?.status()).toBe(404);
});
