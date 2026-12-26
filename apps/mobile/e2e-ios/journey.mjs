// A person's first hour on a real iPhone build, in Apple's simulator: the notebook, then an
// account with an encrypted backup on the real API and a throwaway database on this computer.
// Maestro finds a label on the screen and taps it, the way a finger would. No test code is in the app.
// Usage: node e2e-ios/journey.mjs path/to/HerPages.app
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { te } from "../src/copy/te.ts";

const APP = "com.herpages.app";
const app = process.argv[2];
const OUT = resolve(process.env.EVIDENCE_DIR ?? "ios-evidence");
const PHONE = process.env.SIMULATOR ?? "booted";
const EMAIL = `asha-iphone-${Date.now()}@example.com`;
const CANARY = "canary77aa";
mkdirSync(OUT, { recursive: true });

/** Every picture a flow was asked to take, and those already in the log. */
const pictures = new Set(), shown = new Set();
const run = (tool, ...args) => execFileSync(tool, args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
const simctl = (...args) => run("xcrun", "simctl", ...args);
const ask = async (path) => {
  // A flow blocks this program for longer than the service keeps a connection open, so each question gets its own.
  const answer = await fetch(`http://127.0.0.1:4193${path}`, { headers: { connection: "close" } });
  if (!answer.ok) throw new Error(`${path}: ${await answer.text()}`);
  return answer;
};

// ------------------------------------------------------------ what a finger can do
const exact = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pattern = (wanted) => (wanted instanceof RegExp ? wanted.source : exact(wanted));
const see = (wanted, seconds = 20) => ({ extendedWaitUntil: { visible: pattern(wanted), timeout: seconds * 1000 } });
const reach = (wanted) => ({ scrollUntilVisible: { element: { text: pattern(wanted) }, direction: "DOWN", timeout: 30_000, visibilityPercentage: 60 } });
const tap = (wanted) => ({ tapOn: { text: pattern(wanted) } });
const go = (wanted) => [reach(wanted), tap(wanted)];
const below = (wanted, other) => ({ tapOn: { text: pattern(wanted), below: { text: pattern(other) } } });
/** The return key puts the keyboard away after one line. */
const write = (label, text) => [...go(label), { inputText: text }, { pressKey: "Enter" }];
/** Return begins a new line here, and digits have no return key. Pulling the page puts the keyboard away, slowly enough to count as pulling. */
const PULL = { swipe: { start: "50%,40%", end: "50%,25%", duration: 500 } };
/**
 * The phone itself asks who is holding it before the app may open the notebook. The simulator has a face of its own
 * for that: it is enrolled once, and shown when the phone asks, the way Simulator's own menu does it.
 */
const notify = (...args) => simctl("spawn", PHONE, "notifyutil", ...args);
const enrolFace = () => { notify("-s", "com.apple.BiometricKit.enrollmentChanged", "1"); notify("-p", "com.apple.BiometricKit.enrollmentChanged"); };
const showFace = () => notify("-p", "com.apple.BiometricKit_Sim.pearl.match");
/** The first time, the phone asks whether the app may use the face at all. */
const ALLOW = { runFlow: { when: { visible: "Allow|OK" }, commands: [{ tapOn: { text: "Allow|OK" } }] } };
/**
 * If the phone asks for its passcode instead, on a sheet of its own that takes no text from a test, a finger presses
 * a letter in the middle of the keyboard three times and then the return key in its lower right corner. The
 * simulator takes any passcode that is not empty.
 */
const PASSCODE = [
  { extendedWaitUntil: { visible: "Hello, Asha", timeout: 15_000, optional: true } },
  { runFlow: { when: { notVisible: "Hello, Asha" }, commands: [picture_("passcode"), { tapOn: { point: "50%,76%" } }, { tapOn: { point: "50%,76%" } }, { tapOn: { point: "50%,76%" } }, picture_("passcode-typed"), { tapOn: { point: "87%,89%" } }] } },
];
const writeAndPull = (label, text) => [...go(label), { inputText: text }, PULL];
// Maestro keeps pictures in a folder of its own choosing and refuses any other.
function picture_(name) {
  pictures.add(name);
  return { takeScreenshot: name };
}
const picture = picture_;

/**
 * Maestro starts its helper on the phone again for every flow. The first touch after that was not delivered three times
 * in about forty starts, and never later in a flow: a button stayed as it was although its middle had been pressed. So
 * a flow that goes on where the last one stopped begins with one touch on the empty left edge of the screen, where
 * nothing can be pressed. If that touch is lost, nothing is lost with it.
 */
const WAKE = [{ tapOn: { point: "2%,50%" } }, { waitForAnimationToEnd: { timeout: 3000 } }];

/** Runs one flow. JSON is YAML too, so no library is needed to write it. */
function finger(name, steps, launch) {
  const file = join(OUT, `${name}.yaml`);
  const commands = [...(launch ? [{ launchApp: { appId: APP, clearState: false, stopApp: true } }] : WAKE), ...steps].flat();
  writeFileSync(file, `appId: ${APP}\n---\n${commands.map((command) => `- ${JSON.stringify(command)}`).join("\n")}\n`);
  try {
    execFileSync("maestro", ["--udid", PHONE, "test", "--debug-output", join(OUT, `maestro-${name}`), "--test-output-dir", join(OUT, `maestro-${name}`), "--flatten-debug-output", file], { cwd: OUT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    simctl("io", PHONE, "screenshot", join(OUT, `failed-${name}.png`));
    throw new Error(`${name}\n${String(error.stdout).split("\n").slice(-60).join("\n")}\n${error.stderr}\n${whereTheFingerWent(name)}\n${whatTheAppSaid()}\n${whatIsOnTheScreen()}`);
  }
}
/** The phone's own notes about the app in the last minutes. A fault in the app is written there, a press that never arrived is not. */
function whatTheAppSaid() {
  try {
    const said = simctl("spawn", PHONE, "log", "show", "--last", "3m", "--style", "compact", "--predicate", 'process == "HerPages" AND (messageType == error OR messageType == fault)');
    const lines = said.split("\n").filter((line) => line.trim() && !line.startsWith("Timestamp"));
    return ["The phone's notes about the app:", ...(lines.length ? lines.slice(-30).map((line) => line.slice(0, 260)) : ["Nothing went wrong in the app, as far as the phone knows."])].join("\n");
  } catch (error) {
    return `The phone's notes about the app could not be read: ${String(error).slice(0, 300)}`;
  }
}
/** Maestro's own notes on the flow that failed: where it pressed and what it waited for. */
function whereTheFingerWent(name) {
  const notes = [...filesIn(join(OUT, `maestro-${name}`))].find((path) => basename(path) === "maestro.log");
  if (!notes) return "Maestro kept no notes.";
  const lines = readFileSync(notes, "utf8").split("\n").filter((line) => /tap|swipe|scroll|settle|not found/i.test(line));
  return ["Maestro's notes:", ...lines.slice(-40).map((line) => line.slice(0, 280))].join("\n");
}
/** Every label a finger could find now, with its place. */
function whatIsOnTheScreen() {
  try {
    const said = run("maestro", "--udid", PHONE, "hierarchy");
    const labels = [];
    const read = (node) => {
      const { text, accessibilityText, bounds } = node.attributes ?? {};
      if (text || accessibilityText) labels.push(`${String(text || accessibilityText).replace(/\s+/g, " ").slice(0, 60)} ${bounds}`);
      for (const child of node.children ?? []) read(child);
    };
    read(JSON.parse(said.slice(said.indexOf("{"))));
    return ["On the screen:", ...labels.slice(0, 80)].join("\n");
  } catch (error) {
    return `What is on the screen could not be read: ${String(error).slice(0, 300)}`;
  }
}
/** Small copies in the log: whoever reads the run may not be able to open its files. */
function show(name) {
  shown.add(name);
  const taken = join(OUT, `${name}.png`);
  if (!statSync(taken, { throwIfNoEntry: false })) {
    const kept = [...filesIn(OUT)].find((path) => basename(path) === `${name}.png`);
    assert.ok(kept, `The picture ${name} was not kept`);
    copyFileSync(kept, taken);
  }
  const small = join(OUT, `${name}.jpg`);
  run("sips", "-Z", "700", "-s", "format", "jpeg", "-s", "formatOptions", "45", taken, "--out", small);
  console.log(`PICTURE ${name} ${readFileSync(small).toString("base64")}`);
}
function* filesIn(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path, { throwIfNoEntry: false })?.isDirectory()) yield* filesIn(path);
    else yield path;
  }
}
function nothingReadable(secrets) {
  const folder = simctl("get_app_container", PHONE, APP, "data").trim();
  const found = [];
  let vault = false;
  for (const path of filesIn(folder)) {
    let bytes;
    try { bytes = readFileSync(path); } catch { continue; }
    if (path.endsWith("herpages_vault.db")) {
      vault = true;
      assert.notEqual(bytes.subarray(0, 15).toString("latin1"), "SQLite format 3", "The notebook is not encrypted");
    }
    for (const secret of secrets) if (bytes.includes(secret)) found.push(`${secret} in ${path.slice(folder.length)}`);
  }
  assert.ok(vault, "The notebook's file was not found");
  assert.deepEqual(found, [], "Readable on disk");
}
const results = [];
async function step(title, work) {
  const started = Date.now();
  await work();
  results.push({ title, seconds: Math.round((Date.now() - started) / 1000) });
  console.log(`PASS ${title}`);
}

try {
  simctl("install", PHONE, app);
  enrolFace();

  await step("shows the welcome, Telugu and the help numbers", () => {
    finger("welcome", [
      see("Start my own Pages", 90), picture("welcome"),
      go(/తెలుగులో చూడండి.*/), see(te.welcome.title), picture("telugu"),
      { scrollUntilVisible: { element: { text: pattern(te.welcome.help) }, direction: "UP" } }, tap(te.welcome.help), see(te.help.numbers["in-112"].name), picture("telugu-help"),
      tap(te.common.back), go(/^English.*/), see("Her story belongs to her."),
    ], true);
    for (const name of ["welcome", "telugu", "telugu-help"]) show(name);
  });

  await step("sets up and writes a Page", () => {
    finger("set-up", [
      go("Start my own Pages"), see("Your Pages are kept in an encrypted store on this phone. HerPages has no copy."), go("Continue"),
      write("What should we call you?", "Asha"), go("I'm 18 or older"), go("Continue"), see("What matters most to you now?"), go("Continue"), go("Create my Pages"),
      see("Hello, Asha", 60), go("Write a Page"), write("Title", "Night train"), writeAndPull(/Write here.*/, `Shared an orange ${CANARY}`), go("Save Page"),
      see(new RegExp(`.*${CANARY}.*`)), picture("page"), tap("Back"), see(/^1 leaf.*/), picture("today"),
    ]);
    for (const name of ["page", "today"]) show(name);
  });

  await step("is locked after a restart and opens the same Page", () => {
    finger("restart", [see("Your Pages are locked", 60), tap("Unlock"), { waitForAnimationToEnd: { timeout: 3000 } }, ALLOW, picture("asked")], true);
    show("asked");
    showFace();
    finger("unlocked", [...PASSCODE, see("Hello, Asha", 60), tap("My Pages"), tap(/.*Night train.*/), see(new RegExp(`.*${CANARY}.*`)), tap("Back")]);
    nothingReadable([CANARY, "Night train"]);
  });

  let words = "";
  await step("signs in and turns on an encrypted backup", async () => {
    // She looks before she presses. A press that comes the instant a flow begins can arrive before the app listens again.
    finger("send-code", [see(/.*Night train.*/), tap("You"), go(/^Account and backup.*/), write("Your email", EMAIL), go("Send me a code"), see(/If .* is right, a code is on its way\./)]);
    const code = await (await ask(`/code?email=${encodeURIComponent(EMAIL)}`)).text();
    finger("sign-in", [writeAndPull("Code from the email", code), go("Sign in"), see(/.*HerPages has to confirm that you're an adult first.*/, 40)]);
    await ask(`/adult?email=${encodeURIComponent(EMAIL)}`);
    // Read from the screen one by one, as she would when writing them on paper.
    finger("words", [
      see(/.*HerPages has to confirm that you're an adult first.*/), tap("Back"), go(/^Account and backup.*/), go("Go to recovery words"), go("Show my words"),
      { evalScript: "${output.words = []}" }, { evalScript: "${output.n = 1}" },
      { repeat: { times: 24, commands: [
        { scrollUntilVisible: { element: { id: "word-${output.n}" }, direction: "DOWN" } }, { copyTextFrom: { id: "word-${output.n}" } },
        { evalScript: "${output.words.push(maestro.copiedText)}" }, { evalScript: "${output.n = output.n + 1}" },
      ] } },
      { runScript: { file: resolve("e2e-ios/hand-over.js"), env: { WORDS: "${output.words.join(' ')}" } } },
      go("I've written them down"), see("Check what you wrote"),
    ]);
    words = (await (await ask("/kept")).text()).trim();
    assert.equal(words.split(" ").length, 24, "Not all recovery words were read");
    const list = words.split(" ");
    // Three of them are asked for. The others are skipped because their field is not there.
    finger("prove", [
      ...list.map((word, i) => ({ runFlow: { when: { visible: `Word ${i + 1}` }, commands: [tap(`Word ${i + 1}`), { inputText: word }, { pressKey: "Enter" }] } })),
      go("Check words"), see(/Your recovery words were checked.*/), tap("Back"), go("Agree and turn on backup"), see("Backup saved.", 60), picture("backup"),
    ]);
    show("backup");
    const stored = Buffer.from(await (await ask("/stored")).arrayBuffer()).toString("latin1");
    assert.ok(stored.length > 1000 && !stored.includes(CANARY), "The service holds readable words");
    simctl("terminate", PHONE, APP);
    nothingReadable([CANARY, "Night train", "eyJhbGciOi", list.slice(0, 3).join(" ")]);
  });

  await step("opens the backup on a new iPhone with the written words", async () => {
    simctl("uninstall", PHONE, APP);
    simctl("install", PHONE, app);
    finger("new-phone", [see("Start my own Pages", 90), go(/^Open my backup.*/), write("Your email", EMAIL), go("Send me a code"), see(/If .* is right, a code is on its way\./)], true);
    const code = await (await ask(`/code?email=${encodeURIComponent(EMAIL)}`)).text();
    finger("open-backup", [
      writeAndPull("Code from the email", code), go("Sign in"), go(/^With my 24 recovery words.*/), writeAndPull("Your 24 recovery words", words), below("Open my backup", "Your 24 recovery words"),
      see("Hello, Asha", 90), tap("My Pages"), tap(/.*Night train.*/), see(new RegExp(`.*${CANARY}.*`)), picture("restored"), tap("Back"),
    ]);
    show("restored");
  });

  await step("deletes everything", () => {
    finger("delete", [
      see(/.*Night train.*/), tap("You"), go(/^Privacy and storage.*/), go("Delete everything"), tap("Type DELETE to confirm"), { inputText: "DELETE" }, picture("asked"), { pressKey: "Enter" },
      below("Delete everything", "Cancel"), see("Start my own Pages", 40),
    ]);
  });
} catch (error) {
  console.error(`FAIL after ${results.length} steps\n${error?.stack ?? error}`);
  for (const file of readdirSync(OUT).filter((name) => /^failed-.*\.png$/.test(name))) show(file.replace(/\.png$/, ""));
  // What the flows saw on the way, where they got that far.
  for (const name of pictures) if (!shown.has(name)) try { show(name); } catch { /* not taken */ }
  process.exitCode = 1;
} finally {
  writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
}
