import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { noAccessibilityFaults } from "./account";
import { button, link, openSample, setUp, tab } from "./helpers";

test.beforeEach(({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
});

test("a new person sets up, writes a Page and finds it again", async ({ page }) => {
  await setUp(page);
  await button(page, "Write a Page").click();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Second-hand sari");
  await page.getByLabel("Write here").fill("Blue, with a mend near the border.");
  // Pressing the name of a field is as good as pressing the field.
  await page.getByText("Tags (optional)").click();
  await expect(page.getByLabel("Tags")).toBeFocused();
  await page.keyboard.type("clothes, family");
  await page.getByRole("switch", { name: "Mark as a milestone" }).click();
  await button(page, "Save Page").click();
  await expect(page.getByRole("heading", { name: "Second-hand sari" })).toBeVisible();
  await expect(page.getByTestId("storage-label")).toHaveText("Demo, not kept");
  // Her words are in her lettering, served from here and not by a font service.
  expect(await page.evaluate(() => document.fonts.check("20px TiroHers") && document.fonts.check("20px AnekText"))).toBe(true);

  await button(page, "Back").click();
  await expect(page.getByRole("img", { name: "Your plant, with 1 leaf and 1 flower" }).filter({ visible: true })).toBeVisible();
  await tab(page, "My Pages").click();
  await page.getByLabel("Search your Pages").fill("mend");
  await expect(link(page, /Second-hand sari/)).toBeVisible();
  await page.getByLabel("Search your Pages").fill("nothing like this");
  await expect(page.getByText("No Pages match")).toBeVisible();
});

test("a Page can be about long ago, edited and deleted", async ({ page }) => {
  await setUp(page);
  await button(page, "Write a Page").click();
  await button(page, "Save Page").click();
  await expect(page.getByText("Write a title or a few words first.")).toBeVisible();
  await page.getByLabel("Write here").fill("The night train");
  await page.getByRole("radio", { name: "Another date" }).click();
  await page.getByRole("textbox", { name: "Day", exact: true }).fill("31");
  await page.getByRole("textbox", { name: "Month", exact: true }).fill("2");
  await page.getByRole("textbox", { name: "Year", exact: true }).fill("1975");
  await button(page, "Save Page").click();
  await expect(page.getByText("Enter a real date, for example 2 3 1984.")).toBeVisible();
  await page.getByRole("textbox", { name: "Day", exact: true }).fill("3");
  await button(page, "Save Page").click();
  await expect(page.getByText("3 February 1975").filter({ visible: true })).toBeVisible();

  await button(page, "Edit").click();
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Night train to Vizag");
  await button(page, "Save Page").click();
  await expect(page.getByRole("heading", { name: "Night train to Vizag" })).toBeVisible();

  await button(page, "Delete").click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await tab(page, "My Pages").click();
  await expect(page.getByText("No Pages yet")).toBeVisible();
});

test("leaving the editor halfway keeps the words", async ({ page }) => {
  await setUp(page);
  await button(page, "Write a Page").click();
  await page.getByLabel("Write here").fill("Half a thought");
  await button(page, "Back").click();
  await button(page, "Carry on writing").click();
  await expect(page.getByLabel("Write here")).toHaveValue("Half a thought");
  await button(page, "Discard it").click();
  await expect(page.getByLabel("Write here")).toHaveValue("");
  await button(page, "Back").click();
  await expect(page.getByText("What would you like to remember?")).toBeVisible();
});

test("under-18s and guardians are turned back before anything is saved", async ({ page }) => {
  await page.goto("/");
  await link(page, /Support my daughter/).click();
  await expect(page.getByText(/approved way to confirm guardians/)).toBeVisible();
  await button(page, "Back").click();
  await button(page, "Start my own Pages").click();
  await button(page, "Continue").click();
  await button(page, "Continue").click();
  await expect(page.getByText("Confirm that you're 18 or older to continue.")).toBeVisible();
  await page.getByRole("textbox", { name: "Day", exact: true }).fill("1");
  await page.getByRole("textbox", { name: "Month", exact: true }).fill("1");
  await page.getByRole("textbox", { name: "Year", exact: true }).fill(String(new Date().getFullYear() - 14));
  await page.getByRole("checkbox", { name: "I'm 18 or older" }).click();
  await button(page, "Continue").click();
  await expect(page.getByText(/HerPages isn't open to under-18s yet/)).toBeVisible();
});

test("private screens can't be reached by typing an address", async ({ page }) => {
  for (const path of ["/pages", "/page/new", "/privacy", "/goals"]) {
    await page.goto(path);
    await expect(button(page, "Start my own Pages")).toBeVisible();
  }
});

test("a goal gets steps, a pause and a finish", async ({ page }) => {
  await setUp(page);
  await button(page, "Add a goal").click();
  await page.getByLabel("What would you like to do?").fill("Open a tailoring shop");
  await button(page, "Save goal").click();
  await page.getByLabel("Next small step").fill("Price a sewing machine");
  await button(page, "Add a step").click();
  await expect(page.getByRole("checkbox", { name: "Price a sewing machine" })).toBeVisible();
  await button(page, "Back").click();
  await page.getByRole("checkbox", { name: "Price a sewing machine" }).filter({ visible: true }).click();
  await expect(page.getByText("Add a first small step when you're ready.")).toBeVisible();
  await link(page, /Open a tailoring shop/).click();
  await button(page, "Pause").click();
  await expect(button(page, "Resume")).toBeVisible();
  await button(page, "Resume").click();
  await button(page, "Mark as done").click();
  await expect(button(page, "Reopen")).toBeVisible();
  // The finished step is a leaf, reaching the goal a flower.
  await expect(page.getByText("2 leaves and 1 flower so far")).toBeVisible();
});

test("every leaf on her plant says what it stands for and opens it", async ({ page }) => {
  await openSample(page, /forty-four/);
  await expect(page.getByRole("img", { name: "Your plant, with 10 leaves and 2 flowers" }).filter({ visible: true })).toBeVisible();
  await link(page, /10 leaves, 2 flowers/).click();
  const list = page.getByRole("link").filter({ visible: true });
  await expect(list.filter({ hasText: /^10/ })).toContainText("The list");
  await expect(list.filter({ hasText: "Swam the whole length" })).toContainText("Milestone");
  // Pressing a leaf on the plant names it, and from there she can open what she did.
  const plant = page.getByTestId("plant").filter({ visible: true });
  const { x, y } = (await plant.getByText("5", { exact: true }).boundingBox())!;
  await page.waitForTimeout(2600);
  await page.mouse.click(x + 5, y + 8);
  await expect(page.getByRole("heading", { name: "Swam the whole length" })).toBeVisible();
  await button(page, "Open this Page").click();
  await expect(page.getByText("At 43, in a borrowed cap, holding my breath for most of it.")).toBeVisible();
});

test("what she says matters chooses her plant and nothing else", async ({ page }) => {
  await setUp(page);
  const pot = () => page.getByTestId("plant").filter({ visible: true }).first().getByTestId("pot").locator("img").getAttribute("src");
  const before = await pot();
  await tab(page, "You").click();
  await link(page, "My plant").click();
  await expect(page.getByText("Write your first Page and watch a leaf grow.").filter({ visible: true })).toBeVisible();
  await link(page, /Change what matters to you/).click();
  await page.getByRole("radio", { name: /^Work and money/ }).click();
  await expect(page.getByRole("radio", { name: /^Work and money/ })).toBeChecked();
  await page.goBack();
  await page.goBack();
  await tab(page, "Today").click();
  await expect.poll(pot).not.toBe(before);
});

test("a routine moved by quiet hours can be answered and undone", async ({ page }) => {
  await setUp(page);
  await tab(page, "You").click();
  await link(page, "Routines").click();
  await button(page, "Add a routine").click();
  await button(page, "Save routine").click();
  await expect(page.getByText("Choose at least one day.")).toBeVisible();
  await page.getByLabel("What is it?").fill("Water the tulsi");
  for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]) await page.getByRole("checkbox", { name: day }).click();
  await page.getByLabel("What time?").fill("6:30");
  await button(page, "Save routine").click();
  await page.getByRole("switch", { name: "Quiet hours" }).click();
  // A browser cannot remind anyone, so the demo must not offer it.
  await expect(page.getByRole("switch", { name: "Remind me on this phone" })).toHaveCount(0);
  await expect(page.getByText("The phone app can also remind you; this demo can't.", { exact: false })).toBeVisible();
  await button(page, "Back").click();
  await tab(page, "Today").click();
  await expect(page.getByText("Moved to 07:00 because of quiet hours")).toBeVisible();
  await button(page, "Done: Water the tulsi").click();
  await button(page, "Undo").click();
  await expect(button(page, "Not today: Water the tulsi")).toBeVisible();
});

test("opportunities show their limits and never open an invented site", async ({ page }) => {
  await openSample(page, /forty-four/);
  await tab(page, "Discover").click();
  await page.getByLabel("Search opportunities").fill("overseas");
  await link(page, /Overseas job placement/).click();
  await expect(page.getByText("Please don't apply or send money through this listing.")).toBeVisible();
  await expect(button(page, "Go to the application site")).toHaveCount(0);
  await button(page, "Back").click();
  await button(page, "Clear filters").click();
  await link(page, /Back-to-work mentoring circle/).click();
  await expect(page.getByText(/You chose Work and career/).filter({ visible: true })).toBeVisible();
  await expect(page.getByText(/There is no real application site/)).toBeVisible();
  await button(page, "Save").click();
  await button(page, "Back").click();
  await page.getByRole("radio", { name: "Saved" }).click();
  await expect(link(page, /Back-to-work/)).toHaveCount(1);
});

test("an activity can be done and written about", async ({ page }) => {
  await openSample(page, /seventy-two/);
  await tab(page, "Discover").click();
  await page.getByRole("radio", { name: "Activities" }).click();
  await link(page, /Write down a recipe/).click();
  await button(page, "I did this").click();
  await button(page, "Write about it").click();
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Write down a recipe the way it is told");
});

test("help is reachable before signing up and only hands over to the dialler", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(link(page, "I need help now")).toBeInViewport({ ratio: 1 });
  await link(page, "I need help now").click();
  await button(page, "Call 112, Emergency").click();
  await expect(page.getByText(/doesn't contact anyone for you/)).toBeVisible();
  await button(page, "Cancel").click();
  await expect(button(page, "Call 181, Women Helpline")).toBeVisible();
});

test("a child's sample is shown as a guardian's view and leaves nothing behind", async ({ page }) => {
  await openSample(page, /An eight-year-old/);
  await expect(page.getByText(/viewed as a guardian/).filter({ visible: true })).toBeVisible();
  await tab(page, "You").click();
  await button(page, "Leave sample data").click();
  await expect(button(page, "Start my own Pages")).toBeVisible();
});

test("locking hides Pages and deleting everything starts again", async ({ page }) => {
  await setUp(page);
  await tab(page, "You").click();
  await button(page, "Lock my Pages").click();
  await expect(page.getByText("Your Pages are locked")).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page.getByText("Hello, Asha").filter({ visible: true })).toHaveCount(0);
  await button(page, "Unlock").click();
  await tab(page, "You").click();
  await link(page, "Privacy and storage").click();
  await button(page, "Delete everything").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Delete everything" })).toBeDisabled();
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByRole("button", { name: "Delete everything" }).click();
  await expect(button(page, "Start my own Pages")).toBeVisible();
});

test("the licenses of the libraries in the app can be read", async ({ page }) => {
  await setUp(page);
  await tab(page, "You").click();
  await link(page, "Privacy and storage").click();
  await link(page, /Open-source licenses/).click();
  await expect(link(page, /^react-native$/)).toBeVisible();
  await noAccessibilityFaults(page);
  await link(page, "SQLCipher").click();
  await expect(page.getByText(/ZETETIC LLC/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "SQLCipher" })).toBeInViewport();
  await noAccessibilityFaults(page);
  await button(page, /^Back$/).click();
  await expect(page.getByRole("heading", { name: "Open-source licenses" })).toBeVisible();
});

test("without a service there is nothing about accounts", async ({ page }) => {
  await page.goto("/");
  await expect(link(page, /Open a saved copy/)).toBeVisible();
  await expect(link(page, /Open my backup/)).toHaveCount(0);
  await setUp(page);
  await tab(page, "You").click();
  await expect(link(page, "Account and backup")).toHaveCount(0);
  await link(page, "Privacy and storage").click();
  await expect(page.getByText(/HerPages has no backup service yet/)).toBeVisible();
});

test("nothing private is written to browser storage or sent anywhere", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await setUp(page);
  await button(page, "Write a Page").click();
  await page.getByLabel("Write here").fill("canary-9f3a");
  await button(page, "Save Page").click();
  await expect(page.getByText("canary-9f3a").filter({ visible: true })).toBeVisible();
  const kept = await page.evaluate(async () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, await indexedDB.databases(), document.cookie, location.href]));
  expect(kept).not.toContain("canary");
  expect(kept).not.toContain("Asha");
  expect(requests.filter((url) => !url.startsWith("http://127.0.0.1:4173/"))).toEqual([]);
});

for (const [name, options] of [
  ["light", { colorScheme: "light" }],
  ["dark", { colorScheme: "dark" }],
] as const) {
  test(`main screens pass automated accessibility checks in ${name}`, async ({ page }) => {
    await page.emulateMedia({ ...options, reducedMotion: "reduce" });
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 160)).join(" | ")}`)).toEqual([]);
    };
    await page.goto("/");
    await expect(button(page, "Start my own Pages")).toBeVisible();
    await check();
    await openSample(page, /forty-four/);
    for (const name_ of ["Today", "My Pages", "Discover", "Help", "You"]) {
      await tab(page, name_).click();
      await check();
    }
    await link(page, "Appearance and reading").click();
    await check();
    for (const name_ of ["My plant", "Goals", "About you"]) {
      await button(page, "Back").click();
      await link(page, name_).click();
      await expect(page.getByRole("heading", { name: name_ }).filter({ visible: true })).toBeVisible();
      await check();
    }
  });
}

test("the largest text and simple navigation still fit a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openSample(page, /seventy-two/);
  await tab(page, "You").click();
  await link(page, "Appearance and reading").click();
  await page.getByRole("radio", { name: "Larger" }).click();
  await page.getByRole("switch", { name: "Simpler navigation" }).click();
  await button(page, "Back").click();
  await expect(tab(page, "Discover")).toHaveCount(0);
  await tab(page, "Today").click();
  await expect(link(page, "Discover")).toBeVisible();
  for (const name of ["Today", "My Pages", "Help"]) {
    await tab(page, name).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
  await tab(page, "Today").click();
  await link(page, /9 leaves, 3 flowers/).click();
  await expect(page.getByRole("heading", { name: "My plant" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
