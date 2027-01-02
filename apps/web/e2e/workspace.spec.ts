import { expect, type Page, test } from "@playwright/test";
import { applyTo, enterEmailCode, expectUsable, signIn, someone } from "./helpers.js";

async function register(page: Page, name: string) {
  await page.goto("/work");
  await page.getByRole("link", { name: "Register an organization" }).click();
  await page.getByLabel("Name, as it appears on your website").fill(name);
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return new URL(page.url()).pathname;
}

async function writeListing(page: Page, org: string, title: string) {
  await page.goto(org);
  await page.getByRole("link", { name: "Write a listing" }).click();
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Who runs it").fill("Fictional Science Club");
  await page.getByLabel("Official page with the rules").fill("https://club.example/rules");
  await page.getByLabel("Page where people apply").fill("https://club.example/apply");
  await page.getByLabel("Youngest age").fill("14");
  await page.getByLabel("Who can apply").fill("Anyone who likes asking why.");
  await page.getByRole("textbox", { name: "Deadline" }).fill("2031-03-31T23:59");
  await page.getByLabel("This is a made-up example").check();
  await page.getByRole("button", { name: "Save as a draft" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  return new URL(page.url()).pathname;
}

const code = (page: Page) => page.locator("p.code").last().innerText();

async function verified(page: Page, name: string) {
  await page.goto("/work/editorial");
  await page.getByRole("button", { name: `Verify ${name}` }).click();
  await expect(page.getByRole("button", { name: `Verify ${name}` })).toHaveCount(0);
}

test("a wrong code, a wrong second code and signing out", async ({ page, context }) => {
  const email = someone("careful");
  await page.goto("/work");
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from the email").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /code/i })).toBeVisible();
  await expectUsable(page);

  await enterEmailCode(page, email);
  // One step is not enough to write anything for an organization.
  await expect(page).toHaveURL(/second-step/);
  await expectUsable(page);
  await page.goto("/work/organizations/new");
  await page.getByLabel("Name, as it appears on your website").fill("Too early");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page).toHaveURL(/second-step/);
  await page.getByRole("button", { name: "Set it up" }).click();
  await page.getByLabel("Six-digit code from the app").fill("000000");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /code/i })).toBeVisible();
  await expect(page.locator("p.code")).toBeVisible();

  // Page scripts never see the sign-in, and it is not sent to the public pages.
  expect(await page.evaluate(() => document.cookie)).toBe("");
  const cookies = await context.cookies();
  expect(cookies.length).toBeGreaterThan(0);
  for (const cookie of cookies) expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/work" });
});

test("a form sent from another website is refused, even with her sign-in on it", async ({ browser }) => {
  const page = await signIn(browser, someone("forged"));
  await page.goto("/work/organizations/new");
  // What a page of another website would send: this form, with everything that is hidden in it. Her browser adds her sign-in.
  const form = page.locator("form").filter({ has: page.getByLabel("Name, as it appears on your website") });
  const hidden = await form.locator("input[type=hidden]").evaluateAll((all) => all.map((field) => [(field as HTMLInputElement).name, (field as HTMLInputElement).value]));
  const send = (origin: string, name: string) => page.request.post("/work/organizations/new", { headers: { origin }, multipart: { ...Object.fromEntries(hidden), name }, maxRedirects: 0 });
  for (const elsewhere of ["https://elsewhere.example", "http://127.0.0.1:4184", "null"]) expect((await send(elsewhere, "Forged Trust")).status(), elsewhere).toBe(403);
  await page.goto("/work");
  await expect(page.getByText("Forged Trust")).toHaveCount(0);
  // The same form from its own page is taken, so it was where it came from that was refused.
  const own = await send("http://127.0.0.1:4180", "Honest Trust");
  expect(own.status()).toBe(303);
  await page.goto(own.headers().location!);
  await expect(page.getByRole("heading", { name: "Honest Trust" })).toBeVisible();
});

test("an address the sign-in service will not send to is named as that, not as a wrong code", async ({ page }) => {
  await page.goto("/work/sign-in");
  await page.getByLabel("Work email").fill("somebody@refused.example");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "A code could not be sent to that address" })).toBeVisible();
  await expect(page.getByLabel("Work email")).toBeVisible();
  await expect(page.getByLabel("Code from the email")).toHaveCount(0);
});

test("one visitor asking for codes again and again does not stop the others", async ({ browser }) => {
  const from = async (address: string) => (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": address } })).newPage();
  const ask = async (page: Page) => {
    await page.goto("/work/sign-in");
    await page.getByLabel("Work email").fill(someone("asking"));
    await page.getByRole("button", { name: "Email me a code" }).click();
  };
  const busy = await from("10.9.0.1");
  for (let i = 0; i < 10; i++) {
    await ask(busy);
    await expect(busy.getByLabel("Code from the email")).toBeVisible();
  }
  await ask(busy);
  await expect(busy.getByRole("alert").filter({ hasText: "Too many tries" })).toBeVisible();
  await expect(busy.getByLabel("Work email")).toBeVisible();
  const other = await from("10.9.0.2");
  await ask(other);
  await expect(other.getByLabel("Code from the email")).toBeVisible();
  await Promise.all([busy.context().close(), other.context().close()]);
});

test("a listing goes from an organization's draft to the public list only through a different person", async ({ browser, page: visitor }) => {
  const name = `Fictional Science Club ${Date.now()}`;
  const title = `Made-up science week ${Date.now()}`;
  const owner = await signIn(browser, someone("owner"));
  const org = await register(owner, name);
  const listing = await writeListing(owner, org, title);
  await expectUsable(owner);

  await owner.getByRole("button", { name: "Send to an editor" }).click();
  await expect(owner.getByRole("main").getByRole("alert")).toBeVisible();

  // A mistake is named, and nothing typed is lost.
  await owner.getByText("Change this listing").click();
  const mistakes = [
    ["Page where people apply", "https://127.0.0.1/apply", "https://club.example/apply", /page where people apply needs the full address/],
    ["Oldest age", "9", "", /youngest age is higher/],
    ["Countries", "India", "IN", /two letters, such as IN/],
  ] as const;
  for (const [field, wrong, right, words] of mistakes) {
    await owner.getByLabel(field).fill(wrong);
    await owner.getByRole("button", { name: "Save", exact: true }).click();
    await expect(owner.getByRole("alert").filter({ hasText: words })).toBeVisible();
    await expect(owner.getByLabel(field)).toHaveValue(wrong);
    await owner.getByLabel(field).fill(right);
  }

  const editor = await signIn(browser, someone("editor"), ["editor", "org_verifier"]);
  await verified(editor, name);
  await expectUsable(editor);
  await owner.getByRole("button", { name: "Send to an editor" }).click();
  await expect(owner.getByText("With an editor").first()).toBeVisible();
  // The organization's owner has no way to publish.
  await expect(owner.getByRole("button", { name: "Publish" })).toHaveCount(0);
  expect((await visitor.goto(listing.replace("/work/listings", "/opportunities")))!.status()).toBe(404);

  await editor.goto("/work/editorial");
  await editor.getByRole("link", { name: title }).click();
  await editor.getByLabel("What you found").fill("Matches the official page.");
  await editor.getByRole("button", { name: "Publish" }).click();
  await expect(editor.getByText("Tick every check first")).toBeVisible();
  // Nothing typed is lost by a refusal.
  await expect(editor.getByLabel("What you found")).toHaveValue("Matches the official page.");
  for (const box of await editor.getByRole("checkbox", { name: /it belongs|organizer is real|nothing unusual|ages, cost/ }).all()) await box.check();
  await expectUsable(editor);
  await editor.getByRole("button", { name: "Publish" }).click();
  await expect(editor.getByText("Published", { exact: true }).first()).toBeVisible();

  const publicPage = listing.replace("/work/listings", "/opportunities");
  await visitor.goto(publicPage);
  await expect(visitor.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(visitor.getByText("31 March 2031 at 11:59 pm (India time)")).toBeVisible();

  // A reader reports it and the editor sees that first.
  await visitor.getByText("Tell the editors something is wrong").click();
  await visitor.getByRole("radio", { name: "It asks for something unsafe" }).check();
  await visitor.getByRole("button", { name: "Send to the editors" }).click();
  await expect(visitor.getByText("Thank you.")).toBeVisible();
  await editor.goto("/work/editorial");
  await expect(editor.getByRole("heading", { name: "Reported by readers" })).toBeVisible();
  await editor.getByRole("link", { name: title }).click();
  await expect(editor.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(editor.getByText("It asks for something unsafe (1)")).toBeVisible();
  await owner.goto(listing);
  await expect(owner.getByText("It asks for something unsafe")).toHaveCount(0);

  // A change takes it out of the list, and the editor is shown exactly what changed.
  await owner.getByText("Change this listing").click();
  await owner.getByLabel("Page where people apply").fill("https://elsewhere.example/pay");
  await owner.getByRole("button", { name: "Save", exact: true }).click();
  await expect(owner.getByText("With an editor").first()).toBeVisible();
  await editor.reload();
  const changes = editor.getByRole("table");
  await expect(changes.getByRole("row")).toHaveCount(2);
  await expect(changes).toContainText("https://club.example/apply");
  await expect(changes).toContainText("https://elsewhere.example/pay");
  await editor.getByLabel("What you found").fill("The new application page asks for money.");
  await editor.getByRole("button", { name: "Take down" }).click();
  await expect(editor.getByText("Taken down").first()).toBeVisible();
  await owner.reload();
  await expect(owner.getByText("The new application page asks for money.")).toBeVisible();
  await visitor.goto("/opportunities");
  await expect(visitor.getByRole("link", { name: title })).toHaveCount(0);
});

test("another organization, a member with less access and a removed member", async ({ browser }) => {
  const [owner, outsider, colleague] = await Promise.all([
    signIn(browser, someone("owner")), signIn(browser, someone("outsider")), signIn(browser, someone("colleague"))]);
  const org = await register(owner, `Fictional Library ${Date.now()}`);
  const listing = await writeListing(owner, org, `Made-up reading circle ${Date.now()}`);
  await register(outsider, `Fictional Rival ${Date.now()}`);
  for (const path of [org, listing, "/work/editorial"]) {
    expect((await outsider.goto(path))!.status(), path).toBe(404);
  }

  await colleague.goto("/work");
  await owner.goto(org);
  await owner.getByLabel("Their account code").fill("not a code");
  await owner.getByRole("button", { name: "Add" }).click();
  await expect(owner.getByText("That is not an account code")).toBeVisible();
  await owner.getByLabel("Their account code").fill(await code(colleague));
  await owner.getByLabel("What they may do").selectOption("reviewer");
  await owner.getByRole("button", { name: "Add" }).click();
  await expect(owner.getByText("Added.")).toBeVisible();
  await expectUsable(owner);
  await colleague.goto(org);
  await expect(colleague.getByRole("link", { name: /Made-up reading circle/ })).toBeVisible();
  await expect(colleague.getByRole("link", { name: "Write a listing" })).toHaveCount(0);
  await expect(colleague.getByRole("heading", { name: "People", exact: true })).toHaveCount(0);
  await owner.getByRole("button", { name: "Remove" }).click();
  await expect(owner.getByRole("button", { name: "Remove" })).toHaveCount(0);
  expect((await colleague.goto(org))!.status()).toBe(404);

  await owner.getByRole("button", { name: "Sign out" }).click();
  await expect(owner).toHaveURL(/sign-in/);
  await owner.goto(org);
  await expect(owner).toHaveURL(/sign-in/);
});

test("an organization reads only what its program asked for", async ({ browser }) => {
  const name = `Fictional Fund ${Date.now()}`;
  const owner = await signIn(browser, someone("owner"));
  const org = await register(owner, name);
  await verified(await signIn(browser, someone("verifier"), ["org_verifier"]), name);
  await owner.goto(org);
  await owner.getByRole("link", { name: "Set up a program" }).click();
  await owner.getByLabel("Name of the program").fill("Made-up summer grant");
  await owner.getByRole("checkbox", { name: "Name to use" }).check();
  await owner.getByRole("checkbox", { name: "Statement" }).check();
  await expectUsable(owner);
  await owner.getByRole("button", { name: "Save" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "Made-up summer grant" })).toBeVisible();
  await owner.getByRole("button", { name: "Open for applications" }).click();
  await expect(owner.getByText("Open", { exact: true })).toBeVisible();
  await applyTo(new URL(owner.url()).pathname.split("/").at(-1)!);
  await owner.reload();
  await expect(owner.getByText("under 10").first()).toBeVisible();
  await expectUsable(owner);
  await owner.getByRole("link", { name: /^Application 1/ }).click();
  await expect(owner.getByText("I built a made-up weather station.")).toBeVisible();
  await expect(owner.getByText("Opening this was recorded")).toBeVisible();
  await expectUsable(owner);
  await owner.getByRole("button", { name: "Accept" }).click();
  await expect(owner.getByText("Saved.")).toBeVisible();
  await owner.getByRole("link", { name: "Back to the program" }).click();
  await expect(owner.getByText("Accepted").first()).toBeVisible();
});

test("an activity reaches people's phones only after a second editor went through it", async ({ browser, request }) => {
  const title = `Made-up shadow walk ${Date.now()}`;
  const [writer, checker] = [await signIn(browser, someone("writer"), ["editor"]), await signIn(browser, someone("checker"), ["editor"])];
  const onPhones = async () => (await (await request.get("http://127.0.0.1:4181/v1/catalog/activities")).json()).items.map((a: { title: string }) => a.title);
  await writer.goto("/work/editorial");
  await writer.getByRole("link", { name: "Activities" }).click();
  await expectUsable(writer);
  // Starts from one the app came with, so the words are there already.
  await writer.getByRole("link", { name: "Make a shadow clock" }).click();
  await expect(writer.getByLabel("What needs care")).toHaveValue("Never look straight at the Sun.");
  await writer.getByLabel("Title").fill(title);
  await writer.getByRole("checkbox", { name: "Science" }).uncheck();
  await writer.getByRole("button", { name: "Save as a draft" }).click();
  await expect(writer.getByText("Choose one to four things it is about.")).toBeVisible();
  await expect(writer.getByLabel("Title")).toHaveValue(title);
  await writer.getByRole("checkbox", { name: "Nature and gardening" }).check();
  await expectUsable(writer);
  await writer.getByRole("button", { name: "Save as a draft" }).click();
  await expect(writer.getByRole("heading", { level: 1, name: title })).toBeVisible();
  const page = new URL(writer.url()).pathname;
  await writer.getByRole("button", { name: "Send to another editor" }).click();
  await expect(writer.getByText("You wrote a version of this", { exact: false })).toBeVisible();
  await expect(writer.getByRole("button", { name: "Publish" })).toHaveCount(0);
  expect(await onPhones()).not.toContain(title);

  await checker.goto("/work/editorial/activities");
  await checker.getByRole("link", { name: title }).click();
  await checker.getByLabel("What you found").fill("Did it with a bottle on the balcony.");
  await checker.getByRole("button", { name: "Publish" }).click();
  await expect(checker.getByText("Tick every check first")).toBeVisible();
  for (const box of await checker.getByRole("group", { name: "I went through it and" }).getByRole("checkbox").all()) await box.check();
  await expectUsable(checker);
  await checker.getByRole("button", { name: "Publish" }).click();
  await expect(checker.getByRole("button", { name: "Still right" })).toBeVisible();
  expect(await onPhones()).toContain(title);

  await writer.goto(page);
  await writer.getByText("Change this activity").click();
  await writer.getByLabel("Minutes it takes").fill("50");
  await writer.getByRole("button", { name: "Save", exact: true }).click();
  await expect(writer.getByText("Waiting for another editor")).toBeVisible();
  await checker.goto(page);
  await expect(checker.getByRole("table").getByRole("row")).toHaveCount(2);
  await expect(checker.getByRole("cell", { name: "50 minutes" })).toBeVisible();
});
