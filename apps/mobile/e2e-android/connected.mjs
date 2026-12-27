// The app with a service address, on a real Android build: account, encrypted backup and a
// second phone. The service is the real API on a throwaway database on this computer
// (e2e/service.mts); the emails, the age check and all people are invented.
// Usage: node e2e-android/connected.mjs path/to/connected.apk
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adb, APP, launch, OUT, screen, see, shell, shot, show, sleep, stop, tap, type, useHardwareKeyboard } from "./driver.mjs";

const apk = process.argv[2];
const EMAIL = `asha-android-${Date.now()}@example.com`;
const CANARY = "canary51be";
const results = [];
const ask = async (path) => {
  // adb calls block this program for longer than the service keeps a connection open, so each question gets its own.
  const answer = await fetch(`http://127.0.0.1:4193${path}`, { headers: { connection: "close" } });
  if (!answer.ok) throw new Error(`${path}: ${await answer.text()}`);
  return answer;
};
async function step(title, work) {
  const started = Date.now();
  await work();
  results.push({ title, seconds: Math.round((Date.now() - started) / 1000) });
  console.log(`PASS ${title}`);
}
async function fresh() {
  try { adb("uninstall", APP); } catch { /* not installed */ }
  adb("install", apk);
  // The phone's own 127.0.0.1 leads to this computer for the API, the sign-in and the file storage.
  for (const port of [4191, 4192, 4194]) adb("reverse", `tcp:${port}`, `tcp:${port}`);
  await launch();
}
async function signIn() {
  await type("Your email", EMAIL);
  await tap("Send me a code");
  await see(`If ${EMAIL} is right, a code is on its way.`);
  await type("Code from the email", await (await ask(`/code?email=${encodeURIComponent(EMAIL)}`)).text());
  await tap("Sign in");
}
/** The question on top has a button with the same words as the one that opened it. */
async function confirm(label) {
  await sleep(800);
  const last = screen().filter((node) => node.label === label || node.text === label).at(-1);
  shell(`input tap ${last.x} ${last.y}`);
}
function* filesIn(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) yield* filesIn(path);
    else yield path;
  }
}

let words = [];
try {
  adb("root");
  await sleep(3000);
  adb("wait-for-device");
  shell("cmd connectivity airplane-mode disable");
  useHardwareKeyboard();
  shell("logcat -c");

  await step("signs in with a code from an email", async () => {
    await fresh();
    await tap("Start my own Pages", { timeout: 60_000 });
    await tap("Continue");
    await type("What should we call you?", "Asha");
    await tap("I'm 18 or older");
    await tap("Continue");
    await tap("Continue");
    await tap("Create my Pages");
    await see("Hello, Asha", { timeout: 40_000 });
    await tap("Write a Page");
    await type("Title", "Night train");
    await type("Write here", `Shared an orange ${CANARY}`);
    await tap("Save Page");
    await see(new RegExp(CANARY));
    await tap("Back");
    await tap("You");
    await tap("Account and backup");
    shot("connected-account");
    await signIn();
    await see(/HerPages has to confirm that you're an adult first/, { timeout: 30_000 });
  });

  await step("turns on the backup with recovery words", async () => {
    await ask(`/adult?email=${encodeURIComponent(EMAIL)}`);
    await tap("Back");
    await tap("Account and backup");
    await tap("Go to recovery words");
    await tap("Show my words");
    await see("word-1");
    for (let i = 1; i <= 24; i++) words.push((await see(`word-${i}`, { scroll: true })).text);
    await tap("I've written them down");
    await see("Check what you wrote");
    for (const label of screen().filter((node) => node.type.endsWith("EditText")).map((node) => node.label)) await type(label, words[Number(label.replace(/\D/g, "")) - 1]);
    await tap("Check words");
    await see(/Your recovery words were checked/);
    await tap("Back");
    await tap("Agree and turn on backup");
    await see("Backup saved.", { timeout: 60_000, scroll: true });
    shot("connected-backup");
    const stored = Buffer.from(await (await ask("/stored")).arrayBuffer()).toString("latin1");
    assert.ok(stored.length > 1000 && !stored.includes(CANARY) && !stored.includes("Night train"), "The service holds readable words");
  });

  await step("keeps the sign-in out of readable files", async () => {
    stop();
    const folder = mkdtempSync(join(tmpdir(), "herpages-"));
    adb("pull", `/data/data/${APP}`, folder);
    // Sign-in tokens always begin like this.
    const found = [...filesIn(folder)].filter((path) => { const bytes = readFileSync(path); return ["eyJhbGciOi", CANARY, EMAIL].some((secret) => bytes.includes(secret)); }).map((path) => path.slice(folder.length));
    assert.deepEqual(found, [], "Readable in the app's files");
    assert.ok(!shell("logcat -d -v threadtime").split("\n").some((line) => line.includes("eyJhbGciOi")), "A sign-in token is in the device log");
  });

  await step("asks before it uses the camera, and the camera opens", async () => {
    await launch();
    // The emulator has no screen lock, and the app says "open" where nothing is locked.
    await tap("Open my Pages", { timeout: 40_000 });
    await tap("You");
    await tap("Account and backup");
    await tap("Add a new phone");
    await tap("Read the code");
    await tap(/while using the app/i, { scroll: false });
    await see("Hold the camera over the code on your new phone.", { timeout: 30_000 });
    await sleep(4000);
    shot("connected-camera");
    // Still there: reading pictures did not bring the app down.
    await tap("Cancel");
    await tap("Back");
  });

  await step("opens the backup on a new phone with the written words", async () => {
    await fresh();
    await tap(/^Open my backup/, { timeout: 60_000 });
    await signIn();
    await tap(/^With my other phone/);
    await see("The code for your other phone", { timeout: 30_000 });
    // The screen with the code cannot be photographed, so this picture has to stay black.
    shot("connected-code");
    await tap("Back");
    await tap(/^With my 24 recovery words/);
    await type("Your 24 recovery words", words.join(" "));
    await tap("Open my backup", { filter: (node) => node.type.endsWith("Button") });
    await see("Hello, Asha", { timeout: 60_000 });
    await tap("My Pages");
    await tap("Night train");
    await see(new RegExp(CANARY));
    await tap("Back");
  });

  await step("reads the published list and shows what is open", async () => {
    await tap("Discover");
    await see(/Made-up night-sky course/, { scroll: true, timeout: 30_000 });
    shot("connected-discover");
    await tap("You");
    await tap("Online with HerPages");
    for (const name of ["Programs", "Check-ins", "Circles", "People who help you", "Your plan"]) await see(new RegExp(`^${name}`), { scroll: true });
    shot("connected-online");
    await tap("Back");
  });

  await step("keeps a daughter's Pages in an encrypted notebook of their own", async () => {
    await tap("A daughter's Pages");
    await tap("Ask to be confirmed as a guardian", { timeout: 30_000 });
    await see(/Your request is waiting/);
    const child = await (await ask(`/guardian?email=${encodeURIComponent(EMAIL)}`)).text();
    await tap("Back");
    await tap("A daughter's Pages");
    await tap(/^You're confirmed for a child/, { timeout: 30_000 });
    await tap("I'm her guardian and I agree", { timeout: 30_000 });
    await type("What do you call her?", "Tara");
    await type("Day", "1");
    await type("Month", "5");
    await type("Year", String(new Date().getFullYear() - 12));
    await tap("Create her Pages");
    await tap("Open her Pages", { timeout: 40_000 });
    await see("Hello, Tara", { timeout: 40_000 });
    shot("connected-daughter");
    await tap("Write a Page");
    await type("Title", "The river");
    await type("Write here", `Three boats ${CANARY}`);
    await tap("Save Page");
    await see(new RegExp(CANARY));
    await tap("Back");
    await tap("You");
    await tap("Close her Pages");
    // The emulator has no screen lock, and the app says "open" where nothing is locked.
    await tap("Open my Pages", { timeout: 40_000 });
    await see("Hello, Asha", { timeout: 40_000 });
    const files = () => shell(`find /data/data/${APP}/files -type f`).split("\n").map((line) => line.trim());
    assert.ok(files().some((path) => path.includes(`herpages_child_${child}.db`)), "Her Pages have no file of their own");
    const folder = mkdtempSync(join(tmpdir(), "herpages-"));
    adb("pull", `/data/data/${APP}/files`, folder);
    const readable = [...filesIn(folder)].filter((path) => { const bytes = readFileSync(path); return bytes.includes(CANARY) || bytes.includes("Three boats") || bytes.subarray(0, 15).toString("latin1") === "SQLite format 3"; });
    assert.deepEqual(readable.map((path) => path.slice(folder.length)), [], "Readable in the app's files");
    await tap("You");
    await tap("A daughter's Pages");
    await tap(/^Tara/);
    await tap("Stop looking after her Pages", { timeout: 30_000 });
    await confirm("Stop looking after her Pages");
    await see("Ask to be confirmed as a guardian", { timeout: 40_000, scroll: true });
    assert.ok(!files().some((path) => path.includes("herpages_child_")), "Her Pages are still on the phone");
    await tap("Back");
  });

  await step("deletes the account and keeps the Pages", async () => {
    await tap("Account and backup");
    await tap("Delete my account");
    await type("Type DELETE to confirm", "DELETE");
    await confirm("Delete my account");
    await see("Your email", { timeout: 40_000 });
    await tap("Back");
    await tap("My Pages");
    await see("Night train");
  });
} catch (error) {
  console.error(`FAIL after ${results.length} steps\n${error?.stack ?? error}`);
  shot("connected-failed");
  show("connected-failed");
  try { console.error(shell("logcat -d -t 400 *:E").split("\n").slice(-40).join("\n")); } catch { /* the emulator is gone */ }
  process.exitCode = 1;
} finally {
  show("connected-account", "connected-discover");
  writeFileSync(`${OUT}/connected.json`, JSON.stringify(results, null, 2));
}
