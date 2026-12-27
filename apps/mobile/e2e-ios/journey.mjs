// A person's first hour on a real iPhone build, in Apple's simulator: the notebook, then an
// account with an encrypted backup on the real API and a throwaway database on this computer.
// Maestro finds a label on the screen and taps it, the way a finger would. No test code is in the app.
// Usage: node e2e-ios/journey.mjs path/to/HerPages.app
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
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
/** What stands in for the world outside the phone: her email, the age check and the storage of the backup. */
const SERVICE = "http://127.0.0.1:4193";
const ask = async (path) => {
  // A sitting blocks this program for longer than the service keeps a connection open, so each question gets its own.
  const answer = await fetch(`${SERVICE}${path}`, { headers: { connection: "close" } });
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
/**
 * On the five main screens the glass bar with the tabs floats over the lowest part of the page. A row under it still
 * counts as visible, and a press there goes to the bar: the first run that came this far asked for "Privacy and
 * storage" and found itself on Discover. So there she pulls the page up until what she wants is well above the bar.
 */
const clearOfTheBar = (wanted) => ({ scrollUntilVisible: { element: { text: pattern(wanted) }, direction: "DOWN", timeout: 30_000, visibilityPercentage: 60, centerElement: true } });
const goOnATab = (wanted) => [clearOfTheBar(wanted), tap(wanted)];
/** The first one under the other. A dialog's own button, and not one of the same name on the page behind it. */
const below = (wanted, other) => ({ tapOn: { text: pattern(wanted), below: { text: pattern(other) }, index: "0" } });
/** The return key puts the keyboard away after one line. */
const write = (label, text) => [...go(label), { inputText: text }, { pressKey: "Enter" }];
/** Return begins a new line here, and digits have no return key. Pulling the page puts the keyboard away, slowly enough to count as pulling. */
const PULL = { swipe: { start: "50%,40%", end: "50%,25%", duration: 500 } };
/**
 * The phone itself asks who is holding it before the app may open the notebook. The simulator has a face of its own
 * for that: it is enrolled once. She looks at the phone while she uses it, so whenever it asks, it sees her face
 * within a second, the way Simulator's own menu shows it one. The rest of the time nobody is asking and nothing happens.
 */
const notify = (...args) => simctl("spawn", PHONE, "notifyutil", ...args);
const enrolFace = () => { notify("-s", "com.apple.BiometricKit.enrollmentChanged", "1"); notify("-p", "com.apple.BiometricKit.enrollmentChanged"); };
function lookAtThePhone() {
  const looking = spawn("sh", ["-c", `while :; do xcrun simctl spawn "${PHONE}" notifyutil -p com.apple.BiometricKit_Sim.pearl.match; sleep 1; done`], { stdio: "ignore" });
  return () => looking.kill();
}
/** The first time, the phone asks whether the app may use the face at all. */
const ALLOW = { runFlow: { when: { visible: "Allow|OK" }, commands: [{ tapOn: { text: "Allow|OK" } }] } };
/** Asks the world outside the phone from inside a sitting and keeps the answer under a name, as she would read a code in her email. */
const outside = (keep, path) => ({ runScript: { file: resolve("e2e-ios/outside.js"), env: { ASK: `${SERVICE}${path}`, KEEP: keep } } });
const writeAndPull = (label, text) => [...go(label), { inputText: text }, PULL];
// Maestro keeps pictures in a folder of its own choosing and refuses any other.
function picture(name) {
  pictures.add(name);
  return { takeScreenshot: name };
}

/**
 * One sitting with the phone, as a single flow. Maestro starts its helper on the phone once for a flow, which takes
 * a minute or more on a shared computer. When every small part was a flow of its own, the app stood untouched for
 * that long between two parts, and the next part did not always find what the last one had left: once the open
 * notebook was locked again, and three times the first touch of a part was not delivered. So a sitting starts the
 * app afresh, does everything a person would do before putting the phone down, and depends on nothing an earlier
 * sitting left on the screen. JSON is YAML too, so no library writes it.
 */
function sitting(name, steps) {
  const file = join(OUT, `${name}.yaml`);
  const commands = [{ launchApp: { appId: APP, clearState: false, stopApp: true } }, ...steps].flat();
  writeFileSync(file, `appId: ${APP}\n---\n${commands.map((command) => `- ${JSON.stringify(command)}`).join("\n")}\n`);
  try {
    execFileSync("maestro", ["--udid", PHONE, "test", "--debug-output", join(OUT, `maestro-${name}`), "--test-output-dir", join(OUT, `maestro-${name}`), "--flatten-debug-output", file], { cwd: OUT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    simctl("io", PHONE, "screenshot", join(OUT, `failed-${name}.png`));
    throw new Error(`${name}\n${String(error.stdout).split("\n").slice(-80).join("\n")}\n${error.stderr}\n${whereTheFingerWent(name)}\n${whatTheAppSaid()}\n${whatIsOnTheScreen()}`);
  }
}
/**
 * The phone's own notes about the app in the last minutes: a fault in the app is written there, and so is every time
 * the app was covered, sent to the background or brought back, which is what locks an open notebook.
 */
function whatTheAppSaid() {
  try {
    const said = simctl("spawn", PHONE, "log", "show", "--last", "4m", "--style", "compact", "--predicate",
      'process == "HerPages" AND (messageType == error OR messageType == fault OR (subsystem == "com.apple.UIKit" AND category == "AppLifecycle"))');
    const lines = said.split("\n").filter((line) => line.trim() && !line.startsWith("Timestamp"));
    return ["The phone's notes about the app:", ...(lines.length ? lines.slice(-50).map((line) => line.slice(0, 260)) : ["Nothing went wrong in the app, as far as the phone knows."]), whyItFell()].join("\n");
  } catch (error) {
    return `The phone's notes about the app could not be read: ${String(error).slice(0, 300)}`;
  }
}
/**
 * The report the Mac writes when an app in the simulator falls over: what stopped it and where it was. An app that
 * falls over while opening writes nothing itself, so without this the run only says that the app was not there.
 */
const BEGAN = Date.now();
function whyItFell() {
  const folder = join(homedir(), "Library/Logs/DiagnosticReports");
  let newest;
  try {
    newest = readdirSync(folder).filter((name) => /^HerPages[-_].*\.(ips|crash)$/.test(name)).map((name) => join(folder, name))
      .filter((path) => statSync(path).mtimeMs > BEGAN).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
  } catch { /* the Mac has no such folder yet */ }
  if (!newest) return "The Mac has no report of the app falling over.";
  const text = readFileSync(newest, "utf8");
  const short = (lines) => lines.map((line) => String(line).slice(0, 300)).join("\n");
  try {
    // The first line describes the report, the rest is the report.
    const report = JSON.parse(text.slice(text.indexOf("\n") + 1));
    const images = report.usedImages ?? [];
    const frame = (at) => `  ${images[at.imageIndex]?.name ?? "?"} ${at.symbol ?? `+${at.imageOffset}`}`;
    const fell = (report.threads ?? []).find((thread) => thread.triggered) ?? {};
    return short([
      `The app fell over (${basename(newest)}):`, JSON.stringify(report.exception ?? {}), JSON.stringify(report.termination ?? {}), JSON.stringify(report.asi ?? {}),
      ...(report.lastExceptionBacktrace ?? []).slice(0, 30).map(frame), "Where it was:", ...(fell.frames ?? []).slice(0, 30).map(frame),
    ]);
  } catch {
    return short([`The app fell over (${basename(newest)}):`, ...text.split("\n").slice(0, 90)]);
  }
}
/**
 * Opened the way the home screen opens it, before any finger: an app that falls over while opening gets no further
 * than this, and says why. Without it the first sitting waits for minutes and then only reports an empty screen.
 */
function staysOpen() {
  const opened = simctl("launch", PHONE, APP).trim();
  execFileSync("sleep", ["12"]);
  // The phone lists what is running, with a number in front while it runs.
  const running = simctl("spawn", PHONE, "launchctl", "list").split("\n").some((line) => line.includes(`UIKitApplication:${APP}`) && /^\d+\s/.test(line.trim()));
  if (!running) {
    execFileSync("sleep", ["15"]); // the Mac writes its report a little later
    let said = "";
    try {
      said = simctl("spawn", PHONE, "log", "show", "--last", "2m", "--style", "compact", "--predicate", `eventMessage CONTAINS "${APP}" AND (messageType == error OR messageType == fault)`)
        .split("\n").filter((line) => line.trim() && !line.startsWith("Timestamp")).slice(-30).map((line) => line.slice(0, 300)).join("\n");
    } catch (error) { said = `The phone's notes could not be read: ${String(error).slice(0, 200)}`; }
    simctl("io", PHONE, "screenshot", join(OUT, "failed-opening.png"));
    throw new Error(`The app was opened (${opened}) and was gone twelve seconds later.\n${whyItFell()}\nWhat the phone noted about it:\n${said}`);
  }
  simctl("terminate", PHONE, APP);
}
/** Maestro's own notes on the flow that failed: where it pressed and what it waited for. */
function whereTheFingerWent(name) {
  const notes = [...filesIn(join(OUT, `maestro-${name}`))].find((path) => basename(path) === "maestro.log");
  if (!notes) return "Maestro kept no notes.";
  const all = readFileSync(notes, "utf8").split("\n");
  const lines = all.filter((line) => /tap|swipe|scroll|settle|not found/i.test(line));
  // When nothing was pressed at all, the reason is in what Maestro wrote about opening the app.
  const reasons = lines.length ? [] : all.filter((line) => /launch|unable|exception|error|fail|timed? ?out/i.test(line));
  return ["Maestro's notes:", ...[...lines.slice(-40), ...reasons.slice(-30)].map((line) => line.slice(0, 280))].join("\n");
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
  // What the phone kept of the app's own fetching, by address, if that is where something readable was found.
  if (found.some((line) => line.includes("Cache.db"))) {
    const cache = join(folder, "Library/Caches", APP, "Cache.db");
    try { console.log(`Kept by the phone's web cache:\n${run("sqlite3", cache, "select distinct substr(request_key, 1, instr(request_key || '?', '?') - 1) from cfurl_cache_response")}`); } catch (error) { console.log(`The web cache could not be read: ${error.message}`); }
  }
  assert.deepEqual(found, [], "Readable on disk");
}
const results = [];
/** Something that is wrong but does not stop her. It fails the run at the end, so that one run says everything it found. */
const findings = [];
function later(check) {
  try { check(); } catch (error) { findings.push(error); console.error(`FOUND ${error?.stack ?? error}`); }
}
async function step(title, work) {
  const started = Date.now(), before = findings.length;
  await work();
  const found = findings.length > before;
  results.push({ title, seconds: Math.round((Date.now() - started) / 1000), ...(found ? { found: true } : {}) });
  console.log(`${found ? "DONE, WITH A FINDING:" : "PASS"} ${title}`);
}

try {
  simctl("install", PHONE, app);
  enrolFace();

  await step("opens from the home screen and stays open", staysOpen);

  await step("shows the welcome, Telugu and the help numbers, then sets up and writes a Page", () => {
    sitting("first-evening", [
      see("Start my own Pages", 90), picture("welcome"),
      go(/తెలుగులో చూడండి.*/), see(te.welcome.title), picture("telugu"),
      { scrollUntilVisible: { element: { text: pattern(te.welcome.help) }, direction: "UP" } }, tap(te.welcome.help), see(te.help.numbers["in-112"].name), picture("telugu-help"),
      tap(te.common.back), go(/^English.*/), see("Her story belongs to her."),
      go("Start my own Pages"), see("Your Pages are kept in an encrypted store on this phone. HerPages has no copy."), go("Continue"),
      write("What should we call you?", "Asha"), go("I'm 18 or older"), go("Continue"), see("What matters most to you now?"), go("Continue"), go("Create my Pages"),
      see("Hello, Asha", 60), goOnATab("Write a Page"), write("Title", "Night train"), writeAndPull(/Write here.*/, `Shared an orange ${CANARY}`), go("Save Page"),
      see(new RegExp(`.*${CANARY}.*`)), picture("page"), tap("Back"), see(/^1 leaf.*/), picture("today"),
    ]);
    for (const name of ["welcome", "telugu", "telugu-help", "page", "today"]) show(name);
    // The notebook is open and her Page is in it. None of it may be readable in the app's files.
    nothingReadable([CANARY, "Night train"]);
  });

  let words = "";
  await step("is locked the next day, opens for her face, signs in and turns on an encrypted backup", async () => {
    const lookAway = lookAtThePhone();
    try {
      sitting("next-day", [
        see("Your Pages are locked", 60), picture("locked"), tap("Unlock"), { waitForAnimationToEnd: { timeout: 3000 } }, ALLOW,
        see("Hello, Asha", 60), tap("My Pages"), tap(/.*Night train.*/), see(new RegExp(`.*${CANARY}.*`)), tap("Back"),
        see(/.*Night train.*/), tap("You"), goOnATab(/^Account and backup.*/), write("Your email", EMAIL), go("Send me a code"), see(/If .* is right, a code is on its way\./),
        outside("code", `/code?email=${encodeURIComponent(EMAIL)}`),
        writeAndPull("Code from the email", "${output.code}"), go("Sign in"), see(/.*HerPages has to confirm that you're an adult first.*/, 40),
        // Somebody other than her confirms that she is an adult. The app learns of it when she comes back to the screen.
        outside("confirmed", `/adult?email=${encodeURIComponent(EMAIL)}`),
        tap("Back"), goOnATab(/^Account and backup.*/), go("Go to recovery words"), go("Show my words"),
        // Read from the screen one by one, as she would when writing them on paper.
        { evalScript: "${output.words = []}" }, { evalScript: "${output.n = 1}" },
        { repeat: { times: 24, commands: [
          { scrollUntilVisible: { element: { id: "word-${output.n}" }, direction: "DOWN" } }, { copyTextFrom: { id: "word-${output.n}" } },
          { evalScript: "${output.words.push(maestro.copiedText)}" }, { evalScript: "${output.n = output.n + 1}" },
        ] } },
        // The paper goes into a drawer: the new phone will need it.
        { runScript: { file: resolve("e2e-ios/hand-over.js"), env: { WORDS: "${output.words.join(' ')}" } } },
        go("I've written them down"), see("Check what you wrote"),
        // Three of them are asked for. The others are skipped because their field is not there.
        ...Array.from({ length: 24 }, (_, i) => ({ runFlow: { when: { visible: `Word ${i + 1}` }, commands: [tap(`Word ${i + 1}`), { inputText: `\${output.words[${i}]}` }, { pressKey: "Enter" }] } })),
        go("Check words"), see(/Your recovery words were checked.*/), tap("Back"), go("Agree and turn on backup"), see("Backup saved.", 60), picture("backup"),
      ]);
    } finally {
      lookAway();
    }
    for (const name of ["locked", "backup"]) show(name);
    words = (await (await ask("/kept")).text()).trim();
    const list = words.split(" ");
    assert.equal(list.length, 24, "Not all recovery words were read");
    const stored = Buffer.from(await (await ask("/stored")).arrayBuffer()).toString("latin1");
    assert.ok(stored.length > 1000 && !stored.includes(CANARY), "The service holds readable words");
    simctl("terminate", PHONE, APP);
    later(() => nothingReadable([CANARY, "Night train", "eyJhbGciOi", list.slice(0, 3).join(" ")]));
  });

  await step("opens the backup on a new iPhone with the written words, then deletes everything", () => {
    simctl("uninstall", PHONE, APP);
    simctl("install", PHONE, app);
    sitting("new-phone", [
      see("Start my own Pages", 90), go(/^Open my backup.*/), write("Your email", EMAIL), go("Send me a code"), see(/If .* is right, a code is on its way\./),
      outside("code", `/code?email=${encodeURIComponent(EMAIL)}`),
      writeAndPull("Code from the email", "${output.code}"), go("Sign in"), go(/^With my 24 recovery words.*/), writeAndPull("Your 24 recovery words", words), below("Open my backup", "Your 24 recovery words"),
      see("Hello, Asha", 90), tap("My Pages"), tap(/.*Night train.*/), see(new RegExp(`.*${CANARY}.*`)), picture("restored"), tap("Back"),
      see(/.*Night train.*/), tap("You"), goOnATab(/^Privacy and storage.*/), go("Delete everything"), tap("Type DELETE to confirm"), { inputText: "DELETE" }, picture("asked"), { pressKey: "Enter" },
      below("Delete everything", "Cancel"), see("Start my own Pages", 40),
    ]);
    for (const name of ["restored", "asked"]) show(name);
  });
  if (findings.length) throw findings[0];
} catch (error) {
  console.error(`FAIL after ${results.length} steps\n${error?.stack ?? error}`);
  for (const file of readdirSync(OUT).filter((name) => /^failed-.*\.png$/.test(name))) show(file.replace(/\.png$/, ""));
  // What the flows saw on the way, where they got that far.
  for (const name of pictures) if (!shown.has(name)) try { show(name); } catch { /* not taken */ }
  process.exitCode = 1;
} finally {
  writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
}
