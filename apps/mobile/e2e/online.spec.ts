import { type Browser, expect, type Page, test } from "@playwright/test";
import { ask, enterCode, noAccessibilityFaults, someone } from "./account";
import { box, button, link, openSample, setUp, tab, writePage } from "./helpers";

/**
 * Programs, the AI helper, check-ins, circles, mentoring and the published list, against the
 * real API and database. The people on the other side and the AI supplier are invented.
 */
const answer = async <T>(path: string) => (await (await ask(path)).json()) as T;
const named = (path: string, values: Record<string, string>) => `${path}?${new URLSearchParams(values)}`;
const inDialog = (page: Page, name: string) => page.getByRole("dialog").getByRole("button", { name, exact: true }).click();
let made = 0;
/** Tests run side by side on one service, so everything they make has a name of its own. */
const unique = (words: string) => `${words} ${process.pid}-${++made}`;

/** From Today to one of the online screens. */
async function open(page: Page, screen: string) {
  await tab(page, "You").click();
  await link(page, "Online with HerPages").click();
  await link(page, screen).click();
  await expect(page.getByRole("heading", { name: screen, level: 1 }).filter({ visible: true })).toBeVisible();
}
const back = (page: Page) => button(page, /^Back$/).click();
/** Set up, signed in where she first needs it, and a confirmed adult. She is left on that screen. */
async function arrive(page: Page, screen: string, name = "Asha") {
  const email = someone();
  // Colours are measured, and a dialog that is still fading has none of its own yet.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setUp(page, name);
  await open(page, screen);
  await expect(page.getByText(/Nothing from your Pages goes into it/)).toBeVisible();
  await box(page, "Your email").fill(email);
  await button(page, "Send me a code").click();
  await enterCode(page, email);
  await expect(page.getByText(/HerPages has to confirm that you're an adult first/)).toBeVisible();
  await ask(named("/adult", { email }));
  await back(page);
  await link(page, screen).click();
  return email;
}
async function another(browser: Browser) {
  return (await browser.newContext()).newPage();
}
function everythingSent(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => sent.push(`${request.url()} ${request.postData() ?? ""}`));
  return sent;
}

test("she applies, sees exactly what is sent, and takes it back", async ({ page }) => {
  const title = unique("Made-up evening course");
  const program = await (await ask(named("/program", { title }))).text();
  const sent = everythingSent(page);
  await arrive(page, "Programs");
  await noAccessibilityFaults(page);
  await link(page, new RegExp(title)).click();
  await expect(page.getByText(/Age 18 and older\. Answers are kept for up to 90 days/)).toBeVisible();
  // The organization may ask for a parent's address. An adult is never asked for one.
  await expect(page.getByText(/guardian|parent/i)).toHaveCount(0);

  await button(page, "See what will be sent").click();
  await expect(page.getByText("Fill in at least one answer.")).toBeVisible();
  await box(page, "Email").fill("not an address");
  await button(page, "See what will be sent").click();
  await expect(page.getByText(/Enter an email address, for example/)).toBeVisible();
  await box(page, "Email").fill("");
  await box(page, "Name to use").fill("Asha R");
  await box(page, "Statement").fill("I'd like to learn in the evening.");
  await noAccessibilityFaults(page);
  await button(page, "See what will be sent").click();
  await expect(page.getByText("This goes to Made-up Foundation:")).toBeVisible();
  await expect(page.getByText(/Nobody else outside HerPages can/)).toBeVisible();
  await noAccessibilityFaults(page);
  expect(sent.join("\n")).not.toContain("learn in the evening");
  await button(page, "Agree and send").click();
  await expect(page.getByText("Your application was sent.")).toBeVisible();
  expect(await answer(named("/applications", { id: program }))).toEqual([{ display_name: "Asha R", statement: "I'd like to learn in the evening." }]);

  await button(page, "Your applications").click();
  await expect(page.getByText(/^Sent on /)).toBeVisible();
  await expect(link(page, new RegExp(title))).toHaveCount(0);
  // Her own list stays readable after the program has closed.
  await ask(named("/close-program", { id: program }));
  await back(page);
  await link(page, "Programs").click();
  await expect(link(page, new RegExp(title))).toHaveCount(0);
  await expect(page.getByText("Run by Made-up Foundation", { exact: true })).toBeVisible();
  await button(page, `Take back: ${title}`).click();
  await inDialog(page, "Take back");
  await expect(page.getByText("Your application was taken back.")).toBeVisible();
  expect(await answer(named("/applications", { id: program }))).toEqual([null]);
});

test("the AI helper sends only the text she saw, and a person comes first in a crisis", async ({ page }) => {
  const sent = everythingSent(page);
  await arrive(page, "AI helper");
  await expect(page.getByText(/Your Pages, photos, name and email are never sent/)).toBeVisible();
  await noAccessibilityFaults(page);
  await button(page, "Agree and continue").click();
  await button(page, "See what would be sent").click();
  await expect(page.getByText("Write a few words about what you'd like to do.")).toBeVisible();

  for (const [words, reply] of [
    ["I want to kill myself", /This sounds like something a person should help with/],
    ["My daughter is 9 and wants to swim", /somebody else, or a child/],
    ["Call me on 98765 43210 about swimming", /This seems to hold private details/],
  ] as const) {
    await box(page, "What would you like to do?").fill(words);
    await button(page, "See what would be sent").click();
    await expect(page.getByText(reply)).toBeVisible();
    if (words.startsWith("I want to kill")) await expect(button(page, "Open Help")).toBeVisible();
  }
  const before = await answer<string[]>("/assistant");
  expect(before.join()).not.toMatch(/kill|daughter|98765/);

  // From a goal of her own, with a step she keeps.
  await back(page);
  await back(page);
  await tab(page, "Today").click();
  await writePage(page, "Secret swim", "canary-51aa");
  await back(page);
  await tab(page, "Today").click();
  await button(page, "Add a goal").click();
  await page.getByLabel("What would you like to do?").filter({ visible: true }).fill("Learn to swim");
  await button(page, "Save goal").click();
  await button(page, "Ask the AI helper for small steps").click();
  await expect(box(page, "What would you like to do?")).toHaveValue("Learn to swim");
  await button(page, "See what would be sent").click();
  const shown = await page.getByTestId("disclosed").innerText();
  expect(shown).toContain("Learn to swim");
  await expect(page.getByText("Its own list of activities, the same for everybody")).toBeVisible();
  await expect(page.getByText("Nothing. It is a test on this computer.")).toBeVisible();
  await noAccessibilityFaults(page);
  expect(await answer<string[]>("/assistant")).not.toContain(shown);
  await button(page, "Send this to Stand-in").click();
  await expect(page.getByText("HerPages doesn't keep this answer.", { exact: false })).toBeVisible();
  expect(await answer<string[]>("/assistant")).toContain(shown);
  await noAccessibilityFaults(page);
  await button(page, "Add to my goal: Walk to the pool and look at the times").click();
  await expect(page.getByText("Added", { exact: true })).toBeVisible();
  await button(page, "Ask something else").click();
  await back(page);
  await expect(page.getByText("Walk to the pool and look at the times").filter({ visible: true })).toBeVisible();

  // An answer that claims something untrue is kept from her.
  await button(page, "Ask the AI helper for small steps").click();
  await box(page, "What would you like to do?").fill("Learn to break the rules of chess");
  await button(page, "See what would be sent").click();
  await button(page, "Send this to Stand-in").click();
  await expect(page.getByText(/didn't pass HerPages' checks/)).toBeVisible();
  await expect(page.getByText(/called the police/)).toHaveCount(0);
  expect(sent.join("\n")).not.toMatch(/canary|Secret swim/);
});

test("the AI helper explains one listing from the listing itself", async ({ page }) => {
  await arrive(page, "AI helper");
  await button(page, "Agree and continue").click();
  await back(page);
  await back(page);
  await tab(page, "Discover").click();
  await page.getByRole("radio", { name: "Opportunities" }).or(button(page, "Opportunities")).first().click();
  await link(page, /Made-up night-sky course/).click();
  await button(page, "Ask the AI helper about this listing").click();
  await button(page, "See what would be sent").click();
  await expect(page.getByTestId("disclosed")).toContainText("Fictional Observatory");
  await button(page, "Send this to Stand-in").click();
  await expect(page.getByText("This made-up course is open to anyone who is curious.")).toBeVisible();
  await expect(page.getByText("How long each evening lasts.")).toBeVisible();
  await expect(page.getByText(/^Made-up night-sky course\. https:\/\/example\.com/)).toBeVisible();
  await noAccessibilityFaults(page);
});

test("the published list is read without saying who she is, also later without a connection", async ({ page, context }) => {
  const sent = everythingSent(page);
  await setUp(page);
  await tab(page, "Discover").click();
  await page.getByRole("radio", { name: "Opportunities" }).or(button(page, "Opportunities")).first().click();
  const course = link(page, /Made-up night-sky course/);
  await expect(course).toBeVisible();
  await expect(page.getByText(/without telling it who you are/)).toBeVisible();
  await noAccessibilityFaults(page);
  for (const request of sent.filter((r) => r.includes(":4191"))) expect(request).toMatch(/\/v1\/catalog\/(opportunities(\?\S*)?|activities) $/);
  await course.click();
  await expect(page.getByText("Anyone curious. No telescope needed.").filter({ visible: true }).first()).toBeVisible();
  await noAccessibilityFaults(page);
  await button(page, "Something is wrong with this listing").click();
  await page.getByRole("dialog").getByRole("radio", { name: "It has ended" }).click();
  await inDialog(page, "Send");
  await expect(page.getByText("Thank you. An editor will check it.")).toBeVisible();

  await context.route(/:4191/, (route) => route.abort());
  await page.clock.install();
  await page.clock.setFixedTime(Date.now() + 60 * 60_000);
  await back(page);
  await tab(page, "Today").click();
  await tab(page, "Discover").click();
  await expect(page.getByText(/HerPages can't be reached\. This is the list from/)).toBeVisible();
  await expect(course).toBeVisible();
});

test("the people she chose hear about a missed check-in, also about the last one", async ({ page: hers, browser }) => {
  const contact = await another(browser);
  const email = await arrive(hers, "Check-ins");
  await arrive(contact, "Check-ins", "Meera");
  await noAccessibilityFaults(hers);
  await expect(hers.getByText(/This is not an emergency service/).first()).toBeVisible();
  await button(hers, "Agree and continue").click();
  await expect(hers.getByText("First add somebody you trust. They have to accept.")).toBeVisible();
  await button(hers, "Add somebody").click();
  await box(hers, "Their code").fill("12345");
  await button(hers, "Ask them").click();
  await expect(hers.getByText(/That isn't a complete code/)).toBeVisible();
  await expect(hers.getByText(/Write a name/)).toBeVisible();
  await box(hers, "Their code").fill(await contact.getByTestId("your-code").innerText());
  await box(hers, "What do you call them?").fill("Meera canary");
  const sent = everythingSent(hers);
  await button(hers, "Ask them").click();
  await expect(hers.getByText("Asked. They have to accept on their phone.")).toBeVisible();
  expect(sent.join("\n")).not.toContain("canary");

  await back(contact);
  await link(contact, "Check-ins").click();
  await button(contact, "Accept").click();
  await expect(contact.getByText(/Write a name/)).toBeVisible();
  await box(contact, "What do you call them?").fill("Asha");
  await button(contact, "Accept").click();
  await expect(contact.getByText("Nobody needs you right now.")).toBeVisible();
  await noAccessibilityFaults(contact);

  const look = async (page: Page) => { await back(page); await link(page, "Check-ins").click(); };
  const start = async (long: string, often: string) => {
    await hers.getByRole("checkbox", { name: "Meera canary" }).or(button(hers, "Meera canary")).first().click();
    await hers.getByRole("radiogroup", { name: "For how long?" }).getByRole("radio", { name: long }).click();
    await hers.getByRole("radiogroup", { name: "Check in every" }).getByRole("radio", { name: often }).click();
    await button(hers, "Start").click();
    await expect(hers.getByText("Started.")).toBeVisible();
  };
  await look(hers);
  await button(hers, "Start").click();
  await expect(hers.getByText("Choose at least one person.")).toBeVisible();
  await start("1 hour", "30 minutes");
  await expect(hers.getByText(/^Check in before /)).toBeVisible();
  await noAccessibilityFaults(hers);
  await button(hers, "I'm all right").click();
  await expect(hers.getByText(/^Noted\. Check in again before /)).toBeVisible();

  // Missed by a little: only she is asked. Missed by more than five minutes: Meera is told.
  await ask(named("/late", { email, minutes: "31" }));
  await look(hers);
  await expect(hers.getByText(/^You were due to check in at /)).toBeVisible();
  await expect(hers.getByText("Not told")).toBeVisible();
  await look(contact);
  await expect(contact.getByText("Nobody needs you right now.")).toBeVisible();
  await ask(named("/late", { email, minutes: "5" }));
  await look(contact);
  await expect(contact.getByRole("heading", { name: "Asha may need you" })).toBeVisible();
  await noAccessibilityFaults(contact);
  await look(hers);
  await expect(hers.getByText("Opened on their phone")).toBeVisible();
  await button(contact, "I've seen this").click();
  await expect(contact.getByText("They can see that you've seen it.")).toBeVisible();
  await look(hers);
  await expect(hers.getByText("Says they've seen it")).toBeVisible();
  await button(hers, "I'm all right").click();
  await expect(hers.getByText(/^Noted\. Check in again before /)).toBeVisible();
  await look(contact);
  await expect(contact.getByText("Nobody needs you right now.")).toBeVisible();

  // The last one is missed as well.
  await ask(named("/late", { email, minutes: "36" }));
  await look(contact);
  await expect(contact.getByRole("heading", { name: "Asha may need you" })).toBeVisible();
  await look(hers);
  await button(hers, "I'm all right").click();
  await expect(hers.getByText("Noted. That was the last one, so your check-in has ended.")).toBeVisible();
  await look(contact);
  await expect(contact.getByText("Nobody needs you right now.")).toBeVisible();

  // Asked for at once, and ended.
  await start("1 hour", "15 minutes");
  await button(hers, "Tell my people now").click();
  await inDialog(hers, "Tell my people now");
  await expect(hers.getByText(/HerPages is trying to reach them/)).toBeVisible();
  await button(hers, "End it").click();
  await inDialog(hers, "End it");
  await expect(hers.getByText("Your check-in has ended.")).toBeVisible();
  await button(contact, "Stop: Asha").click();
  await inDialog(contact, "Stop");
  await look(hers);
  await expect(hers.getByText("First add somebody you trust. They have to accept.")).toBeVisible();
});

test("in a circle she writes, answers, reports, blocks and asks for another look", async ({ page: hers, browser }) => {
  const other = await another(browser);
  const name = unique("Night-sky circle");
  await ask(named("/circle", { name }));
  for (const [page, alias] of [[hers, "Asha R"], [other, "Meera K"]] as const) {
    await arrive(page, "Circles");
    await noAccessibilityFaults(page);
    await button(page, "Agree and continue").click();
    await button(page, `Join: ${name}`).click();
    await expect(page.getByText(/Keep other people's stories here/)).toBeVisible();
    await button(page, "Accept the rules and join").click();
    await expect(page.getByText(/Choose a name with 2 to 40 letters/)).toBeVisible();
    if (page === other) {
      await box(page, "Name to use here").fill("Asha R");
      await button(page, "Accept the rules and join").click();
      await expect(page.getByText(/Somebody already uses that name/)).toBeVisible();
    }
    await box(page, "Name to use here").fill(alias);
    await button(page, "Accept the rules and join").click();
    await expect(page.getByText(`You're ${alias} here`).filter({ visible: true })).toBeVisible();
  }
  const look = async (page: Page) => { await back(page); await link(page, new RegExp(name)).click(); await expect(button(page, "Post")).toBeVisible(); };
  const say = async (page: Page, words: string) => {
    await page.getByRole("textbox").filter({ visible: true }).fill(words);
    await button(page, "Post").click();
  };
  const kind = unique("I saw the moon through a window.");
  const unkind = unique("That is a silly thing to say.");
  await button(hers, "Post").click();
  await expect(hers.getByText("Write something first.")).toBeVisible();
  await say(hers, kind);
  await expect(hers.getByText("Posted.")).toBeVisible();
  // Contact details wait for a moderator, and nobody else sees them.
  await say(hers, "Write to me at asha@example.com");
  await expect(hers.getByText("Waiting for a moderator. Only you can see it.")).toBeVisible();
  await noAccessibilityFaults(hers);
  await look(other);
  await expect(other.getByText(kind)).toBeVisible();
  await expect(other.getByText("asha@example.com")).toHaveCount(0);
  await button(other, /^Answer: Asha R/).click();
  await expect(other.getByText("Answering Asha R")).toBeVisible();
  await say(other, unkind);
  await expect(other.getByText("Posted.")).toBeVisible();

  await look(hers);
  await button(hers, /^Report: Meera K/).click();
  await expect(hers.getByRole("dialog", { name: "What is wrong with this post?" })).toBeVisible();
  await noAccessibilityFaults(hers);
  await inDialog(hers, "Send report");
  await expect(hers.getByText("Thank you. A moderator will look at it.")).toBeVisible();
  await button(hers, /^Block: Meera K/).click();
  await inDialog(hers, "Block");
  await expect(hers.getByText("Meera K is blocked.")).toBeVisible();
  await expect(hers.getByText(unkind)).toHaveCount(0);

  await ask(named("/moderate", { words: unkind }));
  await link(hers, "Reports, blocks and decisions").click();
  await expect(hers.getByText("A moderator has decided")).toBeVisible();
  await noAccessibilityFaults(hers);
  await button(hers, "Unblock: Meera K").click();
  await expect(hers.getByText("You haven't blocked anybody.")).toBeVisible();

  await link(other, "Reports, blocks and decisions").click();
  await expect(other.getByText("Your post was taken down", { exact: true })).toBeVisible();
  await expect(other.getByText("This was unkind to somebody else here.")).toBeVisible();
  await expect(other.getByText(/Asha/).filter({ visible: true })).toHaveCount(0);
  await button(other, "Ask for another look").click();
  await box(other, "Why should this be changed?").fill("I meant it as a joke between friends.");
  await noAccessibilityFaults(other);
  await button(other, "Send").click();
  await expect(other.getByText("Another moderator is looking at it.")).toBeVisible();

  await back(hers);
  await button(hers, /^Take back: Asha R/).last().click();
  await inDialog(hers, "Take back");
  await expect(hers.getByText(kind)).toHaveCount(0);
  await button(hers, "Leave this circle").click();
  await inDialog(hers, "Leave this circle");
  await expect(button(hers, `Join: ${name}`)).toBeVisible();
  await button(hers, "Stop using this").click();
  await inDialog(hers, "Stop using this");
  await expect(button(hers, "Agree and continue")).toBeVisible();
});

test("she asks a checked mentor, they talk, and either can end it", async ({ page: hers, browser }) => {
  const mentor = await another(browser);
  const title = unique("Made-up return to work");
  const program = await (await ask(named("/mentor-program", { title }))).text();
  await arrive(mentor, "Mentoring", "Meera");
  await button(mentor, "Agree and continue").click();
  await link(mentor, new RegExp(title)).click();
  await expect(mentor.getByText("Nobody is offering at the moment.")).toBeVisible();
  await button(mentor, "Offer to be a mentor").click();
  await button(mentor, "Send offer").click();
  await expect(mentor.getByText("Write what you can offer.")).toBeVisible();
  await box(mentor, "Name to use as a mentor").fill("Meera K");
  await box(mentor, "What can you offer?").fill("Ten years of returning to work after breaks.");
  await noAccessibilityFaults(mentor);
  await button(mentor, "Send offer").click();
  await expect(mentor.getByText("The organization is checking your offer")).toBeVisible();

  await arrive(hers, "Mentoring");
  await button(hers, "Agree and continue").click();
  await noAccessibilityFaults(hers);
  await link(hers, new RegExp(title)).click();
  await expect(hers.getByText("Nobody is offering at the moment.")).toBeVisible();
  await ask(named("/accept-mentors", { program }));
  await back(hers);
  await link(hers, new RegExp(title)).click();
  await expect(hers.getByText(/Checked by Made-up Foundation: references on 1 December 2026\. A check is no guarantee\./)).toBeVisible();
  await noAccessibilityFaults(hers);
  await button(hers, "Ask Meera K").click();
  await box(hers, "Name to use with this mentor").fill("Asha R");
  await button(hers, "Send request").click();
  await expect(hers.getByText("Your request was sent. The mentor answers it.")).toBeVisible();

  await back(mentor);
  await expect(mentor.getByText("Asha R asks you to be their mentor")).toBeVisible();
  await button(mentor, "Accept: Asha R").click();
  await button(mentor, "Open conversation: Asha R").click();
  await box(mentor, "Write something").fill("Hello, where would you like to begin?");
  await button(mentor, "Post").click();
  await expect(mentor.getByText("Posted.")).toBeVisible();
  await expect(button(mentor, "Leave this circle")).toHaveCount(0);

  await back(hers);
  await button(hers, "Open conversation: Meera K").click();
  await expect(hers.getByText("Hello, where would you like to begin?")).toBeVisible();
  await back(hers);
  await button(hers, "End: Meera K").click();
  await inDialog(hers, "End");
  await expect(hers.getByText("Ended", { exact: true })).toBeVisible();
  await back(mentor);
  await expect(mentor.getByText("Ended", { exact: true })).toBeVisible();
});

test("no screen is wider than a small phone, and samples have none of this", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const title = unique("Made-up course with a rather long name for a small screen");
  await ask(named("/program", { title }));
  await arrive(page, "Check-ins");
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await fits();
  for (const screen of ["Programs", "Circles", "Mentoring", "AI helper"]) {
    await back(page);
    await fits();
    await link(page, screen).click();
    await fits();
  }
  await back(page);
  await link(page, "Programs").click();
  await link(page, new RegExp(title)).click();
  await box(page, "Name to use").fill("A".repeat(120));
  await button(page, "See what will be sent").click();
  await fits();

  await page.evaluate(() => { sessionStorage.clear(); });
  await openSample(page, /forty-four/);
  await tab(page, "You").click();
  await expect(link(page, "Privacy and storage")).toBeVisible();
  await expect(link(page, "Online with HerPages")).toHaveCount(0);
});

test("somebody she trusts follows one application, and sees nothing but how far it is", async ({ page: hers, browser }) => {
  const friend = await another(browser);
  const title = unique("Made-up pottery course");
  const program = await (await ask(named("/program", { title }))).text();
  const seen: string[] = [];
  friend.on("response", (response) => { if (response.url().includes(":4191")) void response.text().then((text) => seen.push(text), () => undefined); });
  await arrive(friend, "People who help you", "Meera");
  await noAccessibilityFaults(friend);
  await expect(friend.getByText("Nobody has asked you.")).toBeVisible();
  const code = await friend.getByTestId("your-code").innerText();

  await arrive(hers, "Programs");
  await link(hers, new RegExp(title)).click();
  await box(hers, "Statement").fill("canary-77cd");
  await button(hers, "See what will be sent").click();
  await button(hers, "Agree and send").click();
  await button(hers, "Your applications").click();
  await button(hers, `Let somebody follow this: ${title}`).click();
  await expect(hers.getByText(/They don't see your answers/)).toBeVisible();
  await button(hers, "Ask them").click();
  await expect(hers.getByText(/That isn't a complete code/)).toBeVisible();
  await expect(hers.getByText(/Write a name/)).toBeVisible();
  await noAccessibilityFaults(hers);
  // Her own code, and one that belongs to nobody, get the same answer.
  for (const wrong of [await hers.getByTestId("your-code").innerText(), "00000000-0000-4000-8000-000000000000"]) {
    await box(hers, "Their code").fill(wrong);
    await box(hers, "What do you call them?").fill("Meera K");
    await button(hers, "Ask them").click();
    await expect(hers.getByText(/That code can't be used/)).toBeVisible();
  }
  await box(hers, "Their code").fill(code);
  await button(hers, "Ask them").click();
  await expect(hers.getByText("Asked. They have to accept on their phone.")).toBeVisible();
  await expect(hers.getByText(new RegExp(`For "${title}"\\. Asked, not answered yet`))).toBeVisible();

  const look = async (page: Page) => { await back(page); await link(page, "People who help you").click(); };
  await look(friend);
  await box(friend, "What do you call them?").fill("Asha");
  await button(friend, "Accept").click();
  await expect(friend.getByText(/^Their application: Sent\. Can see it, until /)).toBeVisible();
  await noAccessibilityFaults(friend);
  await ask(named("/read-application", { id: program }));
  await look(friend);
  await expect(friend.getByText(/^Their application: Being read\./)).toBeVisible();
  expect(seen.join("\n")).not.toMatch(new RegExp(`canary-77cd|${title}|${program}`));

  await back(hers);
  await button(hers, `Let somebody follow this: ${title}`).click();
  await button(hers, "Stop: Meera K").click();
  await inDialog(hers, "Stop");
  await expect(hers.getByText("Nobody does.")).toBeVisible();
  await look(friend);
  await expect(friend.getByText("Nobody has asked you.")).toBeVisible();

  // What she agreed to on the way is on record, with the place to end it.
  await back(hers);
  await back(hers);
  await link(hers, "What you've agreed to").click();
  await expect(hers.getByText("An application to a program")).toBeVisible();
  await expect(hers.getByText("Nothing is waiting to be erased.")).toBeVisible();
  await noAccessibilityFaults(hers);
  await button(hers, "Where you can end it: An application to a program").click();
  await button(hers, `Take back: ${title}`).click();
  await inDialog(hers, "Take back");
  await expect(hers.getByText("Your application was taken back.")).toBeVisible();
  await back(hers);
  await expect(hers.getByText("You haven't agreed to anything.")).toBeVisible();
  await expect(hers.getByRole("heading", { name: "Ended" })).toBeVisible();
});

test("one person pays for another's place and learns only that it is used", async ({ page: hers, browser }) => {
  const payer = await another(browser);
  const paying = await arrive(payer, "Your plan", "Meera");
  await arrive(hers, "Your plan");
  await expect(hers.getByText("Room for backups: 1 GB")).toBeVisible();
  await expect(hers.getByText("AI helper: 0 of 10 answers used this month")).toBeVisible();
  await expect(hers.getByText("Plans can't be bought yet, and there are no prices yet.")).toBeVisible();
  await noAccessibilityFaults(hers);
  const code = await hers.getByTestId("your-code").innerText();

  const look = async (page: Page) => { await back(page); await link(page, "Your plan").click(); };
  await ask(named("/seat", { email: paying }));
  await look(payer);
  await expect(payer.getByText("Not used by anybody")).toBeVisible();
  await button(payer, "Offer it to somebody").click();
  await button(payer, "Offer").click();
  await expect(payer.getByText(/That isn't a complete code/)).toBeVisible();
  await box(payer, "Their code").fill(code);
  await noAccessibilityFaults(payer);
  await button(payer, "Offer").click();
  await expect(payer.getByText("Offered. They decide on their phone.")).toBeVisible();
  await expect(payer.getByText("Offered, not answered yet")).toBeVisible();

  await look(hers);
  await expect(hers.getByText(/They would see only that the place is in use/)).toBeVisible();
  await noAccessibilityFaults(hers);
  await button(hers, "Accept").click();
  await expect(hers.getByText("Accepted. The new limits apply now.")).toBeVisible();
  await expect(hers.getByText("Room for backups: 10 GB")).toBeVisible();
  const told: string[] = [];
  payer.on("response", (response) => { if (response.url().endsWith("/v1/plan")) void response.text().then((text) => told.push(text)); });
  await look(payer);
  await expect(payer.getByText("In use", { exact: true })).toBeVisible();
  await expect.poll(() => told.join()).toContain("in_use");
  expect(told.join()).not.toContain(code);

  await button(hers, "Give up this place").click();
  await inDialog(hers, "Give up this place");
  await expect(hers.getByText("You gave up the place.")).toBeVisible();
  await expect(hers.getByText("Room for backups: 1 GB")).toBeVisible();
  await look(payer);
  await expect(payer.getByText("Not used by anybody")).toBeVisible();
});

test("reviewed activities take the place of the ones the app came with, also offline", async ({ page, context }) => {
  const title = unique("Made-up cloud watching");
  await ask(named("/activity", { title }));
  const sent = everythingSent(page);
  await setUp(page);
  await tab(page, "Discover").click();
  await page.getByRole("radio", { name: "Activities" }).or(button(page, "Activities")).first().click();
  await expect(link(page, new RegExp(title))).toBeVisible();
  await expect(page.getByText("Draw a map of a place you know well")).toHaveCount(0);
  for (const request of sent.filter((r) => r.includes("/activities"))) expect(request).toMatch(/\/v1\/catalog\/activities $/);
  await context.route(/:4191/, (route) => route.abort());
  await link(page, new RegExp(title)).click();
  await expect(page.getByText(/^A HerPages editor checked it on /)).toBeVisible();
  await expect(page.getByText("No editor has reviewed it yet", { exact: false })).toHaveCount(0);
  await noAccessibilityFaults(page);
  await button(page, "I did this").click();
  await button(page, "Write about it").click();
  await expect(box(page, "Title")).toHaveValue(title);
});
