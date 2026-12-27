// A person's first hour on a real iPhone build, in Apple's simulator: the notebook, then an
// account with an encrypted backup on the real API and a throwaway database on this computer.
// Maestro finds a label on the screen and taps it, the way a finger would. No test code is in the app.
// Usage: node e2e-ios/journey.mjs path/to/HerPages.app
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { cpus, homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { alike, light, pixelsOfBmp } from "../e2e/pictures.mjs";
import { te } from "../src/copy/te.ts";

const APP = "com.herpages.app";
const app = process.argv[2];
const OUT = resolve(process.env.EVIDENCE_DIR ?? "ios-evidence");
const PHONE = process.env.SIMULATOR ?? "booted";
const EMAIL = `asha-iphone-${Date.now()}@example.com`;
const CANARY = "canary77aa";
// For the pictures the phone keeps of the app for its list of open apps. A picture of the screen she left is like that
// screen by nearly 1, and a picture with nothing of it by about 0. Back in the app, the screen has to be the one she left.
const SAME_SCREEN = 0.5, BACK_AS_IT_WAS = 0.9;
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
/**
 * She looks at what she has typed. Maestro's helper puts text in as key presses: the first letter, half a second of
 * waiting, then the rest at thirty letters a second, because, as its source says, the phone tends to leave out what
 * comes right after the first letter. Once the title "Night train" arrived as "N", and the run noticed it a sitting
 * later, when no Page of that name was there. Now the field is read where she typed. Nothing is typed a second time:
 * a field that loses letters fails the sitting, with what the phone noted about that typing.
 */
const shows = (text) => (text.includes("${") ? [] : [see(text)]);
const write = (label, text) => [...go(label), { inputText: text }, ...shows(text), { pressKey: "Enter" }];
/** Return begins a new line here, and digits have no return key. Pulling the page puts the keyboard away, slowly enough to count as pulling. */
const PULL = { swipe: { start: "50%,40%", end: "50%,25%", duration: 500 } };
/**
 * The phone itself asks who is holding it before the app may open the notebook. The simulator has a face of its own
 * for that: it is enrolled once. She looks at the phone while she uses it, so one program inside the phone shows her
 * face twice a second for as long as a sitting lasts, and whenever the phone asks, it sees her within half a second.
 * The rest of the time nobody is asking and nothing happens. (A program started on the Mac for every showing took
 * between three and forty seconds to start on a busy computer: the phone waited, and the showings piled up.)
 *
 * The simulator can also be shown a face that it does not know, in the same way: then whenever the phone asks, it
 * sees within half a second that this is not her.
 */
const notify = (...args) => simctl("spawn", PHONE, "notifyutil", ...args);
const enrolFace = () => { notify("-s", "com.apple.BiometricKit.enrollmentChanged", "1"); notify("-p", "com.apple.BiometricKit.enrollmentChanged"); };
const HER_FACE = "com.apple.BiometricKit_Sim.pearl.match", ANOTHER_FACE = "com.apple.BiometricKit_Sim.pearl.nomatch";
const seenIn = (name) => join(OUT, `face-${name}.log`), notShownIn = (name) => join(OUT, `face-${name}-errors.log`);
function showAFace(name, face) {
  const seen = seenIn(name), notShown = notShownIn(name);
  writeFileSync(seen, "");
  writeFileSync(notShown, "");
  // A quarter of an hour of showings, half a second apart: longer than a sitting. Should the program end earlier, it is
  // begun again, and should it not start at all, the face is shown once by a program of its own, as it was at first.
  const showings = Array.from({ length: 1800 }, () => `-p ${face}`).join(" ");
  const show = [
    `echo "began $(date +%s)" >> "${seen}"`,
    `xcrun simctl spawn "${PHONE}" notifyutil -z 500 ${showings} 2>> "${notShown}"; ended=$?`,
    `echo "ended $(date +%s) $ended" >> "${seen}"`,
    `if [ "$ended" != 0 ]; then xcrun simctl spawn "${PHONE}" notifyutil -p ${face} 2>> "${notShown}"; echo "once $(date +%s) $?" >> "${seen}"; fi`,
  ].join("; ");
  const looking = spawn("sh", ["-c", `while :; do ${show}; /bin/sleep 1; done`], { stdio: "ignore", detached: true });
  return () => {
    try { process.kill(-looking.pid); } catch { /* it has ended by itself */ }
    // The program inside the phone belongs to the phone and outlives the one that started it.
    const shown = `notifyutil -z 500 -p ${face}`, left = () => { try { execFileSync("pgrep", ["-f", shown], { stdio: "ignore" }); return true; } catch { return false; } };
    try { execFileSync("pkill", ["-f", shown], { stdio: "ignore" }); } catch { /* nothing of it is left */ }
    // A face that stays in front of the phone would answer the next sitting's question. So this looks until it is gone.
    for (let tries = 0; left() && tries < 20; tries += 1) {
      if (tries === 10) try { execFileSync("pkill", ["-9", "-f", shown], { stdio: "ignore" }); } catch { /* it went by itself */ }
      execFileSync("/bin/sleep", ["0.3"]);
    }
    if (left()) console.log(`A program that shows a face to the phone could not be ended after the sitting ${name}. The next question of the phone may be answered by it.`);
  };
}
const times = (count) => (count === 1 ? "once" : count === 2 ? "twice" : `${count} times`);
const DAY = 86_400;
/** Maestro and the Mac note the time of day only: the moment with that time that is nearest to another moment. */
function momentOf(time, near) {
  const [hours, minutes, seconds] = time.split(":").map(Number);
  const moment = new Date(near);
  moment.setHours(hours, minutes, Math.floor(seconds), Math.round((seconds % 1) * 1000));
  const at = moment.getTime(), half = (DAY * 1000) / 2;
  return at - near > half ? at - DAY * 1000 : near - at > half ? at + DAY * 1000 : at;
}
/**
 * What the Mac is busy with. A press that takes the simulator ten seconds to make and a sheet that takes seventeen
 * seconds to come up are a computer that is doing something else, and the phone's notes do not say what. So for as
 * long as the journey lasts the Mac writes down every three seconds how loaded it is (over the last minute, five
 * minutes and quarter of an hour), its six busiest programs, each with its share of one processor as the Mac
 * averages it over the last minute, and that share for all programs together. The simulator's programs are programs
 * of the Mac and are among them.
 */
const MAC = join(OUT, "mac.log");
function watchTheMac() {
  writeFileSync(MAC, "");
  const note = [
    `printf '%s load %s |' "$(date +%H:%M:%S)" "$(sysctl -n vm.loadavg)"`,
    `ps -A -r -o %cpu= -o ucomm= | awk '{ all += $1 } NR <= 6 { share = $1; $1 = ""; sub(/^ +/, ""); printf " %s %s%%,", $0, share } END { if (NR) printf " all programs together %d%%", all }'`,
    "echo",
  ].join("; ");
  const watching = spawn("sh", ["-c", `while :; do { ${note}; } >> "${MAC}" 2> /dev/null; /bin/sleep 3; done`], { stdio: "ignore", detached: true });
  return () => { try { process.kill(-watching.pid); } catch { /* it has ended by itself */ } };
}
/** The Mac's notes from one moment to another, a line for every three seconds. A line without a figure says nothing and is left out. */
function whatTheMacWasBusyWith(from, to) {
  try {
    return readFileSync(MAC, "utf8").split("\n").filter((line) => /^\d\d:\d\d:\d\d load (\{|.*\| \S)/.test(line))
      .filter((line) => { const at = momentOf(line.slice(0, 8), from); return at >= from && at <= to; }).map((line) => line.replace(/,$/, "").slice(0, 260));
  } catch {
    return [];
  }
}
/** The one note the Mac made nearest to a moment, if it made one within some seconds of it. */
function theMacAt(moment) {
  const near = whatTheMacWasBusyWith(moment - 8000, moment + 4000);
  const apart = (line) => Math.abs(momentOf(line.slice(0, 8), moment) - moment);
  return near.sort((a, b) => apart(a) - apart(b))[0];
}
/** The Mac's notes over a stretch of time, thinned to so many lines at even distances. */
function theMacThrough(from, to, most) {
  const noted = whatTheMacWasBusyWith(from, to);
  return noted.length <= most ? noted : Array.from({ length: most }, (_, i) => noted[Math.round((i * (noted.length - 1)) / (most - 1))]);
}
const HOW_THE_MAC_IS_NOTED = "its load over the last minute, five minutes and quarter of an hour, then its busiest programs with their share of one processor, and that of all programs together";
/**
 * A computer that has only just been switched on is busy with itself, and GitHub switches one on for every run. In
 * the run of f0e0631 the Mac's load over the last minute was 400, with three processors, when the first sitting
 * began, and by its longer averages it had been since before the journey started. On such a Mac the simulator needs
 * ten seconds for a press instead of under one, the sheet for her face comes after the phone has given up waiting
 * for it, and reading the screen takes longer than a flow waits. Nobody uses a phone while it is still starting.
 *
 * So before the app is put on the phone and before every sitting the journey waits until the Mac has time to spare,
 * by the Mac's own count of its processors' time that is free in each of three seconds running. The first time that
 * is at least half, and the journey waits a quarter of an hour at most for it: this is the wait for a Mac that has
 * just been switched on, which reads 0 % for minutes. Before every sitting after that it is three tenths, for two
 * minutes at most. Between two sittings the Mac can read 0 % again for a minute (run 52074368185), and that is what
 * this wait is for. At one half, though, two such waits ran to their two minutes with the Mac at 31 to 38 % free,
 * and both sittings then went as they should (run 52071213629): a Mac at rest reads 51 to 77 %, so one half is
 * near what it reads when nothing is wrong. Twenty minutes in all. The journey says how long it waited and goes on
 * either way: a Mac that never comes to rest is still tested, and the sittings say what it did. (The three limits
 * can be set from outside, in seconds, so that the stand-in for a Mac can try them without waiting for them.)
 */
const SPARE_AT_FIRST = 50, SPARE_LATER = 30, PROCESSORS = cpus().length;
const [WAIT_AT_FIRST_S, WAIT_LATER_S, WAIT_IN_ALL_S] = (process.env.WAITS_FOR_THE_MAC ?? "900,120,1200").split(",").map(Number);
let waitedForTheMac = 0, askedTheMacBefore = false;
/**
 * How much of its processors' time the Mac had free in each of three seconds, with its load and its memory as it
 * says them. Null if the Mac took longer than a minute and a half to answer, which is an answer too.
 */
function timeToSpare() {
  let said;
  try {
    // Four counts, a second apart. The first is an average since the Mac was switched on and says nothing about now.
    said = execFileSync("top", ["-l", "4", "-n", "0", "-s", "1"], { encoding: "utf8", timeout: 90_000, stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    if (error?.code === "ETIMEDOUT") return null;
    throw new Error(String(error?.stderr || error?.message || error).trim().slice(0, 200));
  }
  const free = [...said.matchAll(/^CPU usage:.*?(\d+(?:\.\d+)?)% idle/gm)].map(([, share]) => Number(share)).slice(1);
  if (free.length < 3) throw new Error(`it gave ${free.length} counts of its free time where three were asked for`);
  const last = (label) => said.split("\n").filter((line) => line.startsWith(label)).at(-1)?.trim().replace(/\.$/, "").slice(0, 120);
  return { free, about: [last("Load Avg:"), last("PhysMem:")].filter(Boolean).join("; ") };
}
function untilTheMacHasTimeToSpare(before) {
  const began = Date.now(), most = Math.max(0, Math.min(askedTheMacBefore ? WAIT_LATER_S : WAIT_AT_FIRST_S, WAIT_IN_ALL_S - waitedForTheMac));
  const spare = askedTheMacBefore ? SPARE_LATER : SPARE_AT_FIRST, share = askedTheMacBefore ? "three tenths" : "half";
  askedTheMacBefore = true;
  const said = (count) => (count ? `${count.free.map((free) => Math.round(free)).join(", ")} % of its processors' time free in three seconds running (${count.about})` : "no answer within a minute and a half");
  const enough = (count) => count !== null && count.free.every((free) => free >= spare);
  let first, last, asked = 0;
  try {
    do {
      last = timeToSpare();
      if (asked++ === 0) first = last;
    } while (!enough(last) && (Date.now() - began) / 1000 < most);
  } catch (error) {
    // Without the Mac's own count there is nothing to wait for, and the sittings say what the Mac did.
    console.log(`Before ${before} the Mac could not be asked how busy it is, so the journey did not wait: ${String(error?.message ?? error).slice(0, 240)}`);
    return;
  }
  if (asked === 1 && enough(last)) {
    console.log(`Before ${before} the Mac had time to spare: ${said(last)}.`);
    return;
  }
  const seconds = Math.round((Date.now() - began) / 1000);
  waitedForTheMac += seconds;
  console.log(enough(last)
    ? `Before ${before} the Mac was busy with itself, and the journey waited ${seconds} s until at least ${share} of the time of its ${PROCESSORS} processors was free in three seconds running. At first: ${said(first)}. At last: ${said(last)}.`
    : `Before ${before} the Mac was busy with itself and still was after ${seconds} s${most === 0 ? `; the ${Math.round(WAIT_IN_ALL_S / 60)} minutes that the journey waits in all are used up` : ""}. At first: ${said(first)}. At last: ${said(last)}. The journey goes on all the same.`);
}
const clock = (seconds) => new Date((((seconds % DAY) + DAY) % DAY) * 1000).toISOString().slice(11, 19);
/** From three seconds before she pressed "Unlock" to so many seconds after. Both are seconds of the day, and a day can end in between. */
const aroundTheQuestion = (at, asked, after) => asked !== null && at !== null && ((at - asked + DAY) % DAY <= after || (asked - at + DAY) % DAY <= 3);
/**
 * When she pressed "Unlock", by Maestro's own notes, as seconds of the day. The phone keeps the same clock. Maestro
 * notes when it begins to look for the button and, some seconds later on a busy computer, the press itself.
 */
function whenSheWasAsked(name) {
  const notes = [...filesIn(join(OUT, `maestro-${name}`))].find((path) => basename(path) === "maestro.log");
  if (!notes) return null;
  const lines = readFileSync(notes, "utf8").split("\n");
  const began = lines.findIndex((line) => line.includes('Tap on "Unlock" RUNNING'));
  if (began < 0) return null;
  const at = (lines.slice(began).find((line) => /: Try tapping at \(/.test(line)) ?? lines[began]).match(/^(\d\d):(\d\d):(\d\d)/);
  return at ? Number(at[1]) * 3600 + Number(at[2]) * 60 + Number(at[3]) : null;
}
/** Whether the program that shows a face ran from its beginning until the sitting was over. */
function howTheFaceWasShown(name, whose) {
  const noted = readFileSync(seenIn(name), "utf8").split("\n").map((line) => line.trim().split(" ")).filter(([, at]) => Number.isFinite(Number(at)));
  const began = noted.filter(([what]) => what === "began"), ended = noted.filter(([what]) => what === "ended"), single = noted.filter(([what]) => what === "once");
  if (!began.length) return `The program that shows ${whose} face to the phone was never started.`;
  // The Mac counts seconds from 1970; the phone's notes and Maestro's give the time of day.
  const zone = new Date().getTimezoneOffset() * 60;
  const early = ended.map(([, at, how], i) => `after ${Number(at) - Number(began[i]?.[1] ?? at)} s (it ended with ${how})`);
  const said = early.length || single.length ? readFileSync(notShownIn(name), "utf8").split("\n").filter((line) => line.trim() && !line.includes("terminated with signal 15")) : [];
  return [
    `The program that shows ${whose} face from inside the phone twice a second was started ${times(began.length)}, first at ${clock(Number(began[0][1]) - zone)}. `
      + (early.length ? `It ended before the sitting did: ${early.slice(0, 8).join(", ")}${early.length > 8 ? ` and ${times(early.length - 8)} more` : ""}.` : "It ran until the sitting was over."),
    ...(single.length ? [`After it had ended with an error, the face was shown ${times(single.length)} by a program of its own, as at first; ${single.filter(([, , how]) => how !== "0").length} of these failed.`] : []),
    ...(said.length ? ["What the programs said:", ...said.slice(-6).map((line) => line.slice(0, 300))] : []),
  ].join("\n");
}
/** What the phone itself wrote about asking who is holding it, about the sheet it shows for that, and about the app being covered. */
const FACE_NOTES = [
  'process == "coreauthd"', 'process == "CoreAuthUI"', 'process == "biometrickitd"',
  'subsystem BEGINSWITH "com.apple.LocalAuthentication"', 'subsystem BEGINSWITH "com.apple.BiometricKit"',
  'eventMessage CONTAINS "CoreAuthUI"', 'eventMessage CONTAINS[c] "pearl"',
  '(process == "HerPages" AND subsystem == "com.apple.UIKit" AND category == "AppLifecycle")',
  '(process == "HerPages" AND (messageType == error OR messageType == fault) AND NOT (eventMessage CONTAINS "aptic"))',
];
/** A line of the phone's notes begins with the moment it was written. The phone keeps the Mac's clock. */
const DATED = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}/;
const when = (line) => new Date(`${line.slice(0, 10)}T${line.slice(11, 23)}`).getTime();
/** The phone's notes, one to a line. What a note says on further lines, such as the answer the app was given, is put behind it. */
function notesIn(said) {
  const notes = [];
  for (const line of said.split("\n")) {
    if (DATED.test(line)) notes.push(line);
    else if (notes.length && line.trim() && notes.at(-1).length < 1500) notes[notes.length - 1] += ` ${line.trim()}`;
  }
  return notes;
}
/** The phone also notes the question that is put to its notes, with the very words that are looked for. */
const OWN_QUESTION = /^\S+ \S+ \w+\s+log\[/;
/**
 * The steps of an answer: the app asks, the phone's sheet comes up, the phone looks, sees her or not, and the app is
 * told. For a face the phone does not know, also what its sheet then shows and what is pressed on it.
 */
const STEPS_OF_AN_ANSWER = /Interactive\] evaluatePolicy:|showing UI:|Did show UI|showUI result|glyph did appear|MechanismPearl|will start matching|has matched by|has failed|evaluatePolicy on LAContext|UI dismissed with error|finishing with error|Unable to create XPC listener|No connection endpoint for request|BiometryNoMatch|FaceIdAlertViewController|UI event/;
/**
 * The phone's own note that the face in front of it is not one it knows. The simulator of iOS 26.5 wrote it, in the
 * first run with another face (52074368185), a sixth of a second after it had begun to look:
 * `MechanismPearl[22](run)(par:24) has received no-match from <BKMatchPearlOperation: 0x1050d6300> (lockout state:1)`,
 * and again every half second for as long as the other face stayed in front of it.
 */
const FOUND_UNKNOWN = "has received no-match from";
/**
 * The app's question who is holding the phone, as the phone's service notes it when the question arrives. What the
 * app asks without a sheet, such as whether a face is set up at all, is noted otherwise and is not counted.
 */
const THE_APP_ASKS = /Server,Interactive\] evaluatePolicy:/;
/**
 * The phone's own word that its sheet for the question did not come up. Seen twice, in two forms. Once the service
 * that asks who is there had been started by her press a third of a second before, wrote as a fault that it could not
 * make the connection for its sheet, and answered "cancelled" by itself two seconds later. Once the program that draws
 * the sheet took seventeen seconds to start; the service waits five, wrote as an error that the sheet had not come up
 * in time, and refused. Neither time did the phone begin to look for a face, and both times the press itself had taken
 * the simulator six and ten seconds to make, against less than one in a run that opened: the Mac was that slow just
 * then. What it was busy with is noted since (see `watchTheMac`). Whether a phone in her hand can do the same is not
 * known.
 */
const NO_SHEET = /^\S+ \S+ [FE]\s+(coreauthd|LocalAuthenticationUIService)\[.*(Unable to create XPC listener|No connection endpoint for request|showUI result: Error [^"]*"UI activation timed out)/;
/**
 * A long list of notes made short, in the order in which they were written: what is said over and over is said once,
 * where it is said first, with how often and until when. `often` is how many times the same may be said in full.
 */
function inShort(lines, most, long = 320, often = 20) {
  const kindOf = (line) => line.slice(23).replace(/\[\d+:[0-9a-f]+\]/i, "").replace(/0x[0-9a-f]+|\d+/gi, "#");
  const kinds = new Map();
  for (const line of lines) {
    const kind = kindOf(line), known = kinds.get(kind);
    if (known) Object.assign(known, { times: known.times + 1, last: line.slice(11, 23) });
    else kinds.set(kind, { times: 1, last: line.slice(11, 23), said: false });
  }
  const short = [];
  let inFull = 0;
  for (const line of lines) {
    const kind = kinds.get(kindOf(line));
    if (kind.times <= often) {
      if (inFull++ < most) short.push(line.slice(0, long));
    } else if (!kind.said) {
      kind.said = true;
      short.push(`(${kind.times} times, until ${kind.last}) ${line.slice(0, Math.min(long, 280))}`);
    }
  }
  return inFull > most ? [...short, `(${inFull - most} more lines are in the file)`] : short;
}
/**
 * The phone's own notes about asking who is holding it. After a good sitting, the steps of the answer and how long the
 * phone looked before it saw her. After one that failed, and whenever it is asked for, everything from three seconds
 * before she pressed "Unlock" to so many seconds after, and the rest in short; that longer account is also given
 * back as `inFull`, for a sitting that turns out not to count only after its notes were read. `noSheet` is the phone's
 * own note that it could not put up its sheet, if it wrote one and never began to look. `unknown` is how often the
 * phone noted that it does not know the face, `toldYes` whether the app was given a yes, and `asks` how often the app
 * put its question to the phone.
 */
function whatThePhoneSaidAboutTheFace(name, since, asked, { inFull = false, after = 30, hers = true } = {}) {
  const minutes = Math.ceil((Date.now() - since) / 60_000) + 1, kept = `face-phone-${name}.log`;
  const read = (predicate) => execFileSync("xcrun", ["simctl", "spawn", PHONE, "log", "show", "--last", `${minutes}m`, "--info", "--style", "compact", "--predicate", predicate],
    { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 180_000, stdio: ["ignore", "pipe", "pipe"] });
  let said, narrowed = "";
  try {
    said = read(FACE_NOTES.join(" OR "));
  } catch (error) {
    // Rather a little than nothing: the three programs that ask and answer, by name.
    narrowed = `(The wider question was refused: ${String(error.stderr || error).trim().slice(0, 300)})\n`;
    try { said = read(FACE_NOTES.slice(0, 3).join(" OR ")); } catch (again) { return { ...NOTHING_READ, said: `${narrowed}The phone's notes about asking ${hers ? "for her face" : "who is holding it"} could not be read: ${String(again.stderr || again).trim().slice(0, 300)}` }; }
  }
  const lines = notesIn(said).filter((line) => when(line) >= since - 2000 && !OWN_QUESTION.test(line));
  writeFileSync(join(OUT, kept), `${lines.join("\n")}\n`);
  const secondsOf = (line) => Number(line.slice(11, 13)) * 3600 + Number(line.slice(14, 16)) * 60 + Number(line.slice(17, 19));
  const near = lines.filter((line) => aroundTheQuestion(secondsOf(line), asked, after)), rest = lines.filter((line) => !aroundTheQuestion(secondsOf(line), asked, after));
  const looked = near.find((line) => line.includes("will start matching"));
  const saw = looked && near.find((line) => line.includes("has matched by") && when(line) >= when(looked));
  const told = near.find((line) => line.includes("evaluatePolicy on LAContext") && when(line) >= when(looked ?? line));
  // A refusal comes with the phone's reason in words, such as "Authentication canceled."
  const refused = told?.match(/returned Error .*?Code=-?\d+ "([^"]+?)\.?"/)?.[1];
  // Anything but an error is a yes: the phone gives the app what it has found out about whoever is there.
  const toldYes = Boolean(told) && !told.includes(" returned Error ");
  const noSheet = looked ? null : near.find((line) => NO_SHEET.test(line)) ?? null;
  const unknown = looked ? near.filter((line) => line.includes(FOUND_UNKNOWN) && when(line) >= when(looked)) : [];
  const asks = near.filter((line) => THE_APP_ASKS.test(line)).length;
  const head = [
    `${narrowed}The phone's notes about asking ${hers ? "for her face" : "who is holding it"} (${lines.length} lines, all of them in ${kept}).`,
    asked === null ? `Maestro's notes do not say when ${hers ? "she pressed Unlock" : "Unlock was pressed"}.` : `${hers ? "She pressed Unlock" : "Unlock was pressed"} at ${clock(asked)}.`,
    `The app put its question to the phone ${times(asks)}.`,
    looked
      ? `The phone began to look for ${hers ? "her face" : "a face"} at ${looked.slice(11, 23)} and ${saw ? `saw ${hers ? "it" : "one it knows"} ${((when(saw) - when(looked)) / 1000).toFixed(1)} s later` : `did not see ${hers ? "it" : "one it knows"} in the ${after} seconds after ${hers ? "she pressed" : "the press"}`}.`
      : `The notes do not say that the phone began to look for ${hers ? "her" : "a"} face.`,
    ...(unknown.length ? [`The phone noted ${times(unknown.length)} that it does not know the face, first ${((when(unknown[0]) - when(looked)) / 1000).toFixed(1)} s after it began to look and last at ${unknown.at(-1).slice(11, 23)}.`] : []),
    ...(noSheet ? [`The phone itself wrote that it could not put up its sheet for the question, so nobody was asked: ${noSheet.slice(11, 300)}`] : []),
    told ? `The app was told at ${told.slice(11, 23)}${refused ? `, and the answer was a refusal: "${refused}"` : toldYes ? ", and the answer was a yes" : ", and the answer was an error"}.` : "The notes do not say that the app was told.",
  ];
  const whole = [
    `From three seconds before ${hers ? "she pressed Unlock" : "the press on Unlock"} to ${after} seconds after:`, ...(near.length ? inShort(near, 300) : ["Nothing."]),
    "The rest of the sitting, in short:", ...(rest.length ? inShort(rest, 120) : ["Nothing."]),
  ];
  // What the phone notes twice a second while another face stays in front of it is said once, with how often.
  const steps = ["The steps of the answer:", ...inShort(near.filter((line) => STEPS_OF_AN_ANSWER.test(line)), 60, 260, 3)];
  return { noSheet, looked: Boolean(looked), saw: Boolean(saw), unknown: unknown.length, toldYes, asks, said: [...head, ...(inFull ? whole : steps)].join("\n"), inFull: whole.join("\n") };
}
/** What is known about the phone's question when its notes could not be read: nothing. */
const NOTHING_READ = { noSheet: null, looked: null, saw: null, unknown: null, toldYes: null, asks: null, inFull: "" };
/** Everything this test can say about the phone's question for her face in a sitting. Said after every run, also a good one. */
function aboutTheFace(name, since, { whose = "her", ...how } = {}) {
  try {
    const phone = whatThePhoneSaidAboutTheFace(name, since, whenSheWasAsked(name), { ...how, hers: whose === "her" });
    return { ...phone, said: `${howTheFaceWasShown(name, whose)}\n${phone.said}` };
  } catch (error) {
    return { ...NOTHING_READ, said: `What happened around her face could not be put together: ${String(error?.stack ?? error).slice(0, 600)}` };
  }
}
/**
 * The notebook is shut: the lock screen is what Maestro reads, and neither her name nor the name of her Page is
 * anywhere on it. The lock screen has to be seen first, because a screen that Maestro cannot read shows no name either.
 */
const SHUT = [see("Your Pages are locked", 60), { assertNotVisible: "Hello, Asha" }, { assertNotVisible: { text: ".*Night train.*" } }];
/**
 * Waits so many seconds for something on the screen, and goes on when it has not come. Maestro marks such a wait as
 * done or, when it ended without what it waited for, as a warning, and the journey reads which.
 *
 * Maestro counts a wait from the last press, pull or typed word, and not from the place where the wait stands in the
 * flow: one that comes later after the last press than it is long is over at once (`adjustedToLatestInteraction` in
 * its Orchestra.kt). Looking at the screen until it is still counts as such a press. So this looks at the screen for
 * a second at most first, and the wait after it is as long as it says.
 */
const waitsFor = (text, seconds) => [{ waitForAnimationToEnd: { timeout: 1000 } }, { extendedWaitUntil: { visible: text, timeout: seconds * 1000, optional: true } }];
/**
 * What Apple's own sheet says when it does not know the face in front of the phone. Read in the first run with
 * another face (52074368185): the sheet came up, the phone looked for a sixth of a second, and then its sheet said
 * "Face Not Recognized" and "Try Again" over the buttons "Try Face ID Again" and "Cancel". It stays until somebody
 * presses one of them: the app waits underneath it, and Maestro reads the sheet in place of the app, its words and
 * its two buttons and nothing of the lock screen.
 */
const THE_PHONE_SAYS_NO = "Face Not Recognized";
/**
 * The button on that sheet with which somebody gives up. Nothing on the app's lock screen has that name, so a
 * press on it cannot be a second press on "Unlock" when the sheet is not there.
 */
const CANCEL_ON_THE_PHONES_SHEET = "Cancel";
/** What the lock screen says when the phone has refused. */
const SAYS_STILL_LOCKED = "Still locked.*";
/** Out to the home screen and back into the app, which is left as it is. Maestro is kept from answering questions of the phone on the way. */
const AWAY_AND_BACK = [{ pressKey: "Home" }, { launchApp: { appId: APP, stopApp: false, permissions: {} } }];
/** Nothing is pressed for so many seconds. Maestro has no word for waiting, so it looks for something that never comes. */
const waits = (seconds) => waitsFor("Nothing on the phone has this name", seconds);
/** How Maestro ended a step of a sitting, by the line it printed about it: COMPLETED, WARNED, SKIPPED, FAILED, or nothing. */
const howItEnded = (did, about) => did.split("\n").map((line) => line.trim()).find((line) => line.includes(about) && /(COMPLETED|WARNED|SKIPPED|FAILED)$/.test(line))?.match(/\w+$/)?.[0] ?? "no line about it";
/** The first time, the phone asks whether the app may use the face at all. */
const ALLOW = { runFlow: { when: { visible: "Allow|OK" }, commands: [{ tapOn: { text: "Allow|OK" } }] } };
/** Asks the world outside the phone from inside a sitting and keeps the answer under a name, as she would read a code in her email. */
const outside = (keep, path) => ({ runScript: { file: resolve("e2e-ios/outside.js"), env: { ASK: `${SERVICE}${path}`, KEEP: keep } } });
const writeAndPull = (label, text) => [...go(label), { inputText: text }, ...shows(text), PULL];
// Maestro keeps pictures in a folder of its own choosing and refuses any other.
function picture(name) {
  pictures.add(name);
  return { takeScreenshot: name };
}

/**
 * A press in the simulator is not a finger on glass. For every press Maestro's helper has the phone make a touch
 * screen that exists for that one press, and the phone's own input system has to know the new screen before the touch
 * arrives. On a busy computer the touch can arrive first. Then the phone ends it as cancelled: the app is told that a
 * finger came and went away without pressing, which is no press, and the helper still reports the press as made.
 * Maestro's issue 3686 describes it, mostly for the first press after the helper has started. The phone writes all of
 * it down, so its notes are read after every sitting, also a good one, and what they say is said here.
 */
const TOUCH_NOTES = [
  'eventMessage CONTAINS "unknown senderID"', 'eventMessage CONTAINS "digitizer did disappear"', 'eventMessage CONTAINS "canceling paths"',
  'eventMessage CONTAINS "ignoring digitizer event"', 'eventMessage CONTAINS "previous touch down"',
  'eventMessage CONTAINS "transport:Recap"', 'eventMessage CONTAINS "HIDVS"',
  '(process == "testmanagerd" AND eventMessage CONTAINS "Synthesizing event")',
  '(process CONTAINS "maestro-driver" AND (eventMessage BEGINSWITH "Tapping" OR eventMessage CONTAINS "Error tapping"))',
];
/** Where and when Maestro pressed in a sitting, by its own notes: it writes one such line for every press. */
function herPresses(name, since) {
  let notes;
  try { notes = [...filesIn(join(OUT, `maestro-${name}`))].find((path) => basename(path) === "maestro.log"); } catch { /* Maestro did not get as far as keeping notes */ }
  if (!notes) return [];
  return readFileSync(notes, "utf8").split("\n").map((line) => line.match(/^(\d\d:\d\d:\d\d\.\d+) \[\s*\w+\] \S+: Try tapping at \((\d+), (\d+)\)/)).filter(Boolean)
    .map(([, time, x, y]) => ({ at: momentOf(time, since), time, where: `(${x}, ${y})` }));
}
/**
 * What the phone's input system wrote about the touches of a sitting, and whether her first press never reached the
 * app as a press. After every press, pull and typed word the phone takes the touch screen of that touch away again
 * and notes it; with no finger on it, that is all (93 of 93 such notes in the first run that was read). The first
 * press counts as never arrived only when Maestro pressed exactly once in the sitting and the phone itself wrote, from
 * that press on, that the touch screen went while a finger was down, that it cancelled what was down, or that it left
 * out a part of a touch. A touch from a touch screen it did not know is counted and shown, and is no proof by itself.
 */
function howThePhoneTookHerTouches(name, since, failed) {
  let presses = [];
  try { presses = herPresses(name, since); } catch { /* Maestro's notes could not be read */ }
  const mac = theMacAtHerFirstPress(presses, failed, since);
  try {
    const asked = Date.now(), minutes = Math.ceil((asked - since) / 60_000) + 1;
    const said = execFileSync("xcrun", ["simctl", "spawn", PHONE, "log", "show", "--last", `${minutes}m`, "--info", "--debug", "--style", "compact", "--predicate", TOUCH_NOTES.join(" OR ")],
      { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 180_000, stdio: ["ignore", "pipe", "pipe"] });
    const lines = notesIn(said).filter((line) => when(line) >= since - 2000 && !OWN_QUESTION.test(line));
    writeFileSync(join(OUT, `touches-${name}.log`), `${lines.join("\n")}\n`);
    const away = lines.filter((line) => line.includes("digitizer did disappear"));
    const down = away.filter((line) => !/contacts: (contacts: )?\[\]/.test(line));
    const paths = lines.filter((line) => line.includes("canceling paths"));
    const unknown = lines.filter((line) => line.includes("unknown senderID"));
    const odd = lines.filter((line) => /ignoring digitizer event|previous touch down/.test(line));
    const took = lines.map((line) => line.match(/ maestro-driver\S* .*Tapping took (\d+(?:\.\d+)?)/)).filter(Boolean).map(([, seconds]) => Number(seconds));
    const pressBefore = (line) => presses.filter(({ at }) => at <= when(line) + 1000).at(-1);
    const told = [...new Set([...down, ...paths, ...unknown, ...odd])].sort((a, b) => when(a) - when(b));
    const proof = presses.length === 1 ? [...down, ...paths, ...odd].filter((line) => when(line) >= presses[0].at - 1000) : [];
    // After a sitting that failed, the order of things around her first press: that is where a touch gets lost.
    const first = failed && presses[0] ? lines.filter((line) => when(line) >= presses[0].at - 2000 && when(line) <= presses[0].at + 20_000) : [];
    return {
      firstPressNeverArrived: proof.length > 0,
      said: [
        `How the phone took her touches: Maestro pressed ${times(presses.length)} in this sitting. By the phone's own notes (${lines.length} lines, read in ${Math.round((Date.now() - asked) / 1000)} s and kept in touches-${name}.log) it made a touch screen for one touch and took it away again ${times(away.length)}, as it does for every press, pull and typed word. Taken away while a finger was still down: ${down.length}. Lines about cancelling what was down: ${paths.length}; about a touch from a touch screen it did not know: ${unknown.length}; about a touch it could not place: ${odd.length}.`,
        howLongThePressesTook(took),
        ...told.slice(0, 40).map((line) => { const press = pressBefore(line); return `${line.slice(0, 320)}${press ? `  (Maestro's press before it: ${press.time} at ${press.where})` : "  (before Maestro's first press)"}`; }),
        ...(told.length > 40 ? [`(${told.length - 40} more such lines)`] : []),
        ...(first.length ? [`What the phone noted from two seconds before her first press (${presses[0].time} at ${presses[0].where}) to twenty seconds after:`, ...first.slice(0, 80).map((line) => line.slice(0, 260))] : []),
        ...mac,
      ].join("\n"),
    };
  } catch (error) {
    return { firstPressNeverArrived: false, said: [`The phone's notes about her touches could not be read: ${String(error?.stderr || error?.stack || error).trim().slice(0, 400)}`, ...mac].join("\n") };
  }
}
/**
 * How long the simulator needed to make each press, by the helper's own notes. Under a second when the Mac has time
 * for it. Six and ten seconds the two times the phone could not put up its sheet for her face.
 */
function howLongThePressesTook(took) {
  if (!took.length) return "The helper did not note how long a press took.";
  const [first, ...rest] = took, s = (seconds) => seconds.toFixed(1);
  return `The simulator needed ${s(first)} s to make her first press${rest.length ? `, and between ${s(Math.min(...rest))} and ${s(Math.max(...rest))} s for each of the ${rest.length} after it` : ""} (the helper's own notes).`;
}
/** The Mac around her first press: one line after a good sitting, a minute of them after one that failed. */
function theMacAtHerFirstPress(presses, failed, since) {
  if (!presses[0]) {
    // A sitting can fail before anything is pressed: then the Mac's notes through all of it, thinned.
    const through = failed ? theMacThrough(since, Date.now(), 16) : [];
    return through.length ? [`What the Mac was busy with through this sitting, in which nothing was pressed (${HOW_THE_MAC_IS_NOTED}):`, ...through] : [];
  }
  const { at } = presses[0];
  const noted = failed ? whatTheMacWasBusyWith(at - 15_000, at + 45_000) : [theMacAt(at)].filter(Boolean);
  if (!noted.length) return ["The Mac noted nothing about itself around her first press."];
  return [failed ? `What the Mac was busy with from fifteen seconds before her first press to forty-five seconds after (${HOW_THE_MAC_IS_NOTED}):` : `The Mac at her first press (${HOW_THE_MAC_IS_NOTED}):`, ...noted];
}
/**
 * What the phone noted about the last text that was typed in a sitting: Maestro's helper as it typed, the keyboards
 * the simulator made and took away for it, and what the phone's own programs wrote about a keyboard. Read after a
 * sitting that failed only, because typing has gone wrong once and nothing was kept of it.
 */
const TYPING_NOTES = [
  '(process CONTAINS "maestro-driver" AND (eventMessage BEGINSWITH "first character" OR eventMessage BEGINSWITH "remaining text" OR eventMessage BEGINSWITH "Text input duration"))',
  '(process == "testmanagerd" AND eventMessage CONTAINS "Synthesizing event")',
  'eventMessage CONTAINS "HIDVS"', 'eventMessage CONTAINS "transport:Recap"',
  '((process == "HerPages" OR process == "SpringBoard" OR process == "backboardd") AND eventMessage CONTAINS "eyboard")',
];
function howThePhoneTookHerTyping(name, since) {
  try {
    const notes = [...filesIn(join(OUT, `maestro-${name}`))].find((path) => basename(path) === "maestro.log");
    const typings = notes ? readFileSync(notes, "utf8").split("\n").filter((line) => !line.includes(" metadata CommandMetadata(")).map((line) => line.match(/^(\d\d:\d\d:\d\d\.\d+) .*: Input text (.*) RUNNING$/)).filter(Boolean) : [];
    if (!typings.length) return "Nothing was typed in this sitting.";
    const [, time, text] = typings.at(-1), at = momentOf(time, since), minutes = Math.ceil((Date.now() - since) / 60_000) + 1;
    const said = execFileSync("xcrun", ["simctl", "spawn", PHONE, "log", "show", "--last", `${minutes}m`, "--info", "--debug", "--style", "compact", "--predicate", TYPING_NOTES.join(" OR ")],
      { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 180_000, stdio: ["ignore", "pipe", "pipe"] });
    const lines = notesIn(said).filter((line) => when(line) >= at - 2000 && when(line) <= at + 10_000 && !OWN_QUESTION.test(line));
    writeFileSync(join(OUT, `typing-${name}.log`), `${lines.join("\n")}\n`);
    return [
      `What the phone noted about her typing, from two seconds before Maestro began the last text of this sitting (${text.length} letters, ${time}) to ten seconds after (${lines.length} lines, kept in typing-${name}.log):`,
      ...(lines.length ? inShort(lines, 80) : ["Nothing."]),
      `What the Mac was busy with meanwhile (${HOW_THE_MAC_IS_NOTED}):`, ...whatTheMacWasBusyWith(at - 5000, at + 12_000),
    ].join("\n");
  } catch (error) {
    return `The phone's notes about her typing could not be read: ${String(error?.stderr || error?.stack || error).trim().slice(0, 400)}`;
  }
}
/** The sittings that were begun a second time, and why. Said with the result, so that no run looks smoother than it was. */
const begunAgain = [];
/** A sitting begins again once at most, whatever the reason. */
const hasBegunAgain = (name) => begunAgain.some((one) => one.name === name);
const CANCELLED_PRESS = { key: "begunAgainAfterTheSimulatorCancelledTheFirstPress", why: "the simulator cancelled the first press of the sitting before the app got it" };
const NOBODY_ASKED = { key: "begunAgainAfterTheSimulatorCouldNotAskWhoIsThere", why: "the simulator could not put up its own sheet for the question who is holding it, so nobody was asked" };

/**
 * One sitting with the phone, as a single flow. Maestro starts its helper on the phone once for a flow, which takes
 * a minute or more on a shared computer. When every small part was a flow of its own, the app stood untouched for
 * that long between two parts, and the next part did not always find what the last one had left: once the open
 * notebook was locked again, and three times the first touch of a part was not delivered. So a sitting starts the
 * app afresh, does everything a person would do before putting the phone down, and depends on nothing an earlier
 * sitting left on the screen. JSON is YAML too, so no library writes it.
 *
 * No press is ever made a second time because the first one did nothing: an app that ignores a press must fail here.
 * Here, one thing only begins a sitting again, once: the phone's own notes say that it cancelled her first press
 * before the app got it. Nothing has been pressed in the app then, so beginning again is the same sitting. A cancelled
 * press later in a sitting fails it, with the phone's notes, because the app is no longer as it was.
 *
 * `againWhenFailed: false` is for a sitting in which the notebook has to stay shut. There a flow that failed may have
 * failed because the notebook was open, and nothing may begin it again. What a flow that ran to its end says about
 * her first press is given back with what Maestro printed.
 */
function sitting(name, steps, { asItBegins, againWhenFailed = true } = {}) {
  const file = join(OUT, `${name}.yaml`);
  const commands = [{ launchApp: { appId: APP, clearState: false, stopApp: true } }, ...steps].flat();
  writeFileSync(file, `appId: ${APP}\n---\n${commands.map((command) => `- ${JSON.stringify(command)}`).join("\n")}\n`);
  for (;;) {
    untilTheMacHasTimeToSpare(`the sitting ${name}`);
    // A face comes in front of the phone when the Mac is ready for the sitting, and not before.
    asItBegins?.();
    const began = Date.now();
    console.log(`The Mac as the sitting ${name} begins: ${theMacAt(began) ?? "it has noted nothing about itself"}`);
    try {
      const did = execFileSync("maestro", ["--udid", PHONE, "test", "--debug-output", join(OUT, `maestro-${name}`), "--test-output-dir", join(OUT, `maestro-${name}`), "--flatten-debug-output", file], { cwd: OUT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
      const touches = howThePhoneTookHerTouches(name, began);
      console.log(touches.said);
      return { did, firstPressNeverArrived: touches.firstPressNeverArrived };
    } catch (error) {
      const touches = howThePhoneTookHerTouches(name, began, true);
      // Maestro says in its last lines why a flow failed. When it says nothing, how it ended is all there is.
      const ended = error.signal ? `Maestro was ended from outside (${error.signal}).` : `Maestro ended by itself, with ${error.status}.`;
      const told = `${String(error.stdout).split("\n").slice(-80).join("\n")}\n${error.stderr}\n${ended}\n${whereTheFingerWent(name)}\n${touches.said}`;
      if (againWhenFailed && touches.firstPressNeverArrived && !hasBegunAgain(name)) {
        const seen = `cancelled-${name}`;
        simctl("io", PHONE, "screenshot", join(OUT, `${seen}.png`));
        console.log(`BEGUN AGAIN ${name}: the phone cancelled her first press before the app got it, so nothing in the app was pressed and the sitting begins once more.\n${told}`);
        try { show(seen); } catch { /* the picture is only for whoever reads this */ }
        begunAgain.push({ name, ...CANCELLED_PRESS });
        // What Maestro and the phone noted about the sitting that did not count stays, under another name.
        renameSync(join(OUT, `maestro-${name}`), join(OUT, `maestro-${name}-cancelled`));
        try { renameSync(join(OUT, `touches-${name}.log`), join(OUT, `maestro-${name}-cancelled`, "touches.log")); } catch { /* the phone's notes could not be read */ }
        continue;
      }
      simctl("io", PHONE, "screenshot", join(OUT, `failed-${name}.png`));
      // The screen first: reading the phone's notes takes a while.
      const screen = whatIsOnTheScreen();
      throw new Error(`${name}\n${told}\n${howThePhoneTookHerTyping(name, began)}\n${whatTheAppSaid()}\n${screen}`);
    }
  }
}
/**
 * A sitting in which the phone asks who is holding it. Unless told otherwise, her face is in front of the phone from
 * before the app opens until the sitting is over. What the phone noted about its question is said after every run,
 * also a good one.
 *
 * The flow never presses "Unlock" a second time, so that a fault of the app cannot hide behind a second try. One
 * thing only begins such a sitting again, once: the sitting failed, the phone never began to look for a face, and the
 * phone's own service wrote that it could not put up its sheet for the question. Nobody was asked then, the notebook
 * is as locked as before, and beginning again is the same sitting. A refusal without that note fails the run.
 *
 * `shut` is for a sitting in which the notebook has to stay shut. A locked notebook stays shut also when the phone
 * never asks, so such a sitting counts only if the phone, by its own notes, began to look for a face, noted that it
 * does not know it, never saw one it knows, never gave the app a yes, and was asked by the app once and no more. A
 * flow that failed there never begins again: it may have failed because the notebook was open, and a second try must
 * not be able to hide that. A flow that ran to its end has seen the notebook shut at every step. If the phone's notes
 * then say that nobody was asked at all, because its sheet did not come up or because it cancelled the one press on
 * "Unlock", the sitting has shown nothing, and it begins again, once.
 */
function sittingWithAFace(name, steps, { whose = "her", inFront = () => showAFace(name, HER_FACE), shut = false, after = 30 } = {}) {
  let lookAway = () => {};
  // The face comes anew for every try, so that every try is the whole sitting.
  const asItBegins = () => { lookAway(); lookAway = inFront(); };
  try {
    for (;;) {
      const began = Date.now();
      let failed = null, sat = null;
      try { sat = sitting(name, steps, { asItBegins, againWhenFailed: !shut }); } catch (error) { failed = error; }
      // The pretended face is the one part of this test that the phone does not do by itself.
      const face = aboutTheFace(name, began, { whose, inFull: failed !== null, after });
      console.log(face.said);
      let nobodyAsked = !shut && face.noSheet ? NOBODY_ASKED : null;
      const nothingShown = sat && shut ? whyAShutSittingShowsNothing(face) : null;
      if (nothingShown) {
        // The notes in full, which a sitting that counts does not need.
        console.log(face.inFull);
        failed = new Error(`${name}\n${nothingShown}`);
        nobodyAsked = face.noSheet ? NOBODY_ASKED : face.looked === false && sat.firstPressNeverArrived ? CANCELLED_PRESS : null;
      }
      if (!failed) return sat.did;
      if (!nobodyAsked || hasBegunAgain(name)) throw failed;
      console.log(`BEGUN AGAIN ${name}: ${nobodyAsked === NOBODY_ASKED ? "the phone could not put up its own sheet for the question" : "the phone cancelled the press on \"Unlock\" before the app got it"}, by its own notes, so nobody was asked. Nothing was opened, and the sitting begins once more.\n${failed.message}`);
      begunAgain.push({ name, ...nobodyAsked });
      // What Maestro and the phone noted about the sitting that did not count stays, under another name.
      const aside = join(OUT, `maestro-${name}-nobody-asked`);
      renameSync(join(OUT, `maestro-${name}`), aside);
      for (const [kept, as] of [[`face-phone-${name}.log`, "face-phone.log"], [`touches-${name}.log`, "touches.log"]]) {
        try { renameSync(join(OUT, kept), join(aside, as)); } catch { /* the phone's notes could not be read */ }
      }
      try {
        // A flow that failed left a picture of the screen. One that ran to its end did not: the screen as it is now.
        const seen = join(OUT, `nobody-asked-${name}.png`), left = join(OUT, `failed-${name}.png`);
        if (existsSync(left)) renameSync(left, seen);
        else simctl("io", PHONE, "screenshot", seen);
        show(`nobody-asked-${name}`);
      } catch { /* the picture is only for whoever reads this */ }
    }
  } finally {
    lookAway();
  }
}
/**
 * Why a sitting in which the notebook had to stay shut, and did, shows nothing about a face the phone does not know.
 * Null when it does: the phone looked, found the face unknown, and the app got no yes.
 */
function whyAShutSittingShowsNothing(face) {
  if (face.looked === null) return "The phone's notes could not be read, so nothing says whether it looked for a face.";
  if (face.saw) return "The phone saw a face it knows, and hers was never shown.";
  if (face.toldYes) return "The phone gave the app a yes, and her face was never shown.";
  if (!face.looked) return "The phone never began to look for a face, so this sitting has shown nothing about a face it does not know.";
  if (!face.unknown) return "The phone began to look for a face, and its notes do not say that it found the face unknown. Without that note nothing says why the notebook stayed shut.";
  if (face.asks !== 1) return `The app put its question to the phone ${times(face.asks)} in this sitting. It may ask once: nothing presses "Unlock" a second time, and the app does not ask by itself when it is brought back.`;
  return null;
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
  const all = readFileSync(notes, "utf8").split("\n").filter((line) => !line.includes(" metadata CommandMetadata("));
  const lines = all.filter((line) => /tap|swipe|scroll|settle|animation|not found|request failed|unreachable/i.test(line));
  // When nothing was pressed at all, the reason is in what Maestro wrote about opening the app.
  const reasons = lines.length ? [] : all.filter((line) => /launch|unable|exception|error|fail|timed? ?out/i.test(line));
  return ["Maestro's notes:", ...[...lines.slice(-60), ...reasons.slice(-30)].map((line) => line.slice(0, 280))].join("\n");
}
/** Every label a finger could find now, with its place, and set in by how deep it lies in what Maestro read. */
function whatIsOnTheScreen() {
  try {
    const said = run("maestro", "--udid", PHONE, "hierarchy");
    const labels = [];
    const read = (node, depth) => {
      const { text, accessibilityText, bounds } = node.attributes ?? {};
      if (text || accessibilityText) labels.push(`${" ".repeat(Math.min(depth, 30))}${String(text || accessibilityText).replace(/\s+/g, " ").slice(0, 60)} ${bounds}`);
      for (const child of node.children ?? []) read(child, depth + 1);
    };
    read(JSON.parse(said.slice(said.indexOf("{"))), 0);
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
    // A sitting that began again took its first pictures twice: the newer one is of the sitting that counted.
    const kept = [...filesIn(OUT)].filter((path) => basename(path) === `${name}.png`).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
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
/** The Mac's own reader of the words in a picture, built once from read-words.swift. */
let reader;
function wordsIn(picture) {
  if (!reader) {
    const built = join(OUT, "read-words");
    run("xcrun", "swiftc", "-O", resolve("e2e-ios/read-words.swift"), "-o", built);
    reader = built;
  }
  return run(reader, picture).split("\n").map((line) => line.trim()).filter(Boolean);
}
/** A picture as the Mac can make it small and plain: 74 across and 160 down, which is the shape of the phone's screen. */
function plainAndSmall(picture, as) {
  const small = join(OUT, `${as}.bmp`);
  run("sips", "-s", "format", "bmp", "-z", "160", "74", picture, "--out", small);
  return pixelsOfBmp(readFileSync(small));
}
/**
 * A phone keeps a picture of every open app for its list of open apps, and whoever holds the phone can turn to that
 * list without opening the app. An iPhone writes that picture into the app's own folder when the app leaves the
 * screen. In this sitting she left for the home screen with her Page open, and `hers` is the picture of the screen
 * she left. This finds every picture the phone has kept since the sitting began and says of each how much it is the
 * screen she left and which words the Mac can read in it.
 *
 * It returns what is wrong, one sentence for each thing, and nothing when the phone kept at least one picture, none
 * of them is the screen she left, and the Mac reads none of `herWords` in any. A picture that cannot be opened or
 * read is wrong too: it says nothing about her Page.
 */
function whatThePhoneKept(hers, began, herWords) {
  const folder = simctl("get_app_container", PHONE, APP, "data").trim(), phone = folder.split("/Containers/")[0], wrong = [];
  const under = (directory) => { try { return [...filesIn(directory)]; } catch { return []; } };
  const all = [...under(join(folder, "Library")), ...under(join(phone, "Library/Caches/Snapshots")), ...under(join(phone, "Library/SplashBoard"))];
  const files = all.filter((path) => /\.(ktx|atx|png|jpe?g|heic|tiff?)$/i.test(path)).map((path) => ({ path, ...statSync(path) })).sort((a, b) => b.mtimeMs - a.mtimeMs);
  console.log(`What the phone kept as pictures, newest first (${files.length} of ${all.length} files; the sitting in which she left for the home screen, with her Page on the screen, began ${Math.round((Date.now() - began) / 1000)} s ago):\n${files.slice(0, 30).map(({ path, size, mtimeMs }) => `  ${Math.round((Date.now() - mtimeMs) / 1000)} s ago, ${size} bytes: ${path.replace(phone, "")}`).join("\n")}`);
  const said = (error) => String(error.stderr || error.message).trim().slice(0, 300);
  // The Mac's reader has to find her words where they are, or finding none in a kept picture says nothing.
  const has = (lines, word) => lines.some((line) => line.toLowerCase().includes(word.toLowerCase()));
  let left = null;
  try {
    left = light(plainAndSmall(hers, "left"), undefined, 6, 10);
    const read = wordsIn(hers);
    console.log(`In the picture of the screen she left the Mac reads: ${JSON.stringify(read)}`);
    const missed = herWords.filter((word) => !has(read, word));
    if (missed.length) wrong.push(`The Mac does not read ${missed.map((word) => `"${word}"`).join(" and ")} in the picture of the screen she left, so it cannot say that a kept picture is without her words`);
  } catch (error) {
    wrong.push(`The picture of the screen she left could not be looked at, so the kept pictures cannot be compared with it: ${said(error)}`);
  }
  // What the phone had kept before this sitting is not of her Page. In the runs so far the newest of it was the picture the app starts with.
  const sinceSheLeft = files.filter(({ mtimeMs }) => mtimeMs >= began), before = files.find(({ mtimeMs }) => mtimeMs < began);
  if (sinceSheLeft.length === 0) wrong.push(`The phone kept no picture of the app in the sitting in which she left it with her Page open (${files.length} older ones), so nothing can be said about what its list of open apps shows`);
  const plain = (path, name) => {
    const png = join(OUT, `${name}.png`);
    run("sips", "-s", "format", "png", path, "--out", png);
    return png;
  };
  let earlier = null;
  try { if (before) earlier = light(plainAndSmall(plain(before.path, "kept-before"), "kept-before"), undefined, 6, 10); } catch (error) { console.log(`The newest picture from before this sitting could not be opened: ${said(error)}`); }
  sinceSheLeft.slice(0, 8).forEach(({ path }, i) => {
    const name = `kept-${i + 1}`, where = path.replace(phone, "");
    try {
      const opened = plain(path, name), cells = light(plainAndSmall(opened, name), undefined, 6, 10), read = wordsIn(opened);
      const same = left ? alike(cells, left) : null, hersInIt = herWords.filter((word) => has(read, word));
      console.log(`${name} (${where}): ${same === null ? "it could not be compared with the screen she left" : `it is the screen she left by ${same.toFixed(2)} (1 is that screen, about 0 has nothing of it)`}${earlier ? `, and the newest picture the phone had kept before this sitting by ${alike(cells, earlier).toFixed(2)}` : ""}. The Mac reads in it: ${JSON.stringify(read)}`);
      if (same !== null && !(same < SAME_SCREEN)) wrong.push(`A picture the phone kept of the app for its list of open apps is the screen she left (${name}, by ${same.toFixed(2)}, and ${SAME_SCREEN} or more counts as that screen)`);
      if (hersInIt.length) wrong.push(`In a picture the phone kept of the app for its list of open apps the Mac reads ${hersInIt.map((word) => `"${word}"`).join(" and ")} (${name})`);
      const small = join(OUT, `${name}.jpg`);
      run("sips", "-Z", "700", "-s", "format", "jpeg", "-s", "formatOptions", "45", opened, "--out", small);
      console.log(`PICTURE ${name} ${readFileSync(small).toString("base64")}`);
    } catch (error) {
      wrong.push(`A picture the phone kept of the app for its list of open apps could not be looked at (${name}, ${where}), so nothing can be said about it: ${said(error)}`);
    }
  });
  if (sinceSheLeft.length > 8) wrong.push(`The phone kept ${sinceSheLeft.length} pictures in this sitting, and only the newest 8 were looked at`);
  return wrong;
}
/** How much two pictures of the phone's screen show the same screen: 1 for the same, about 0 for nothing in common. */
function sameScreens(one, other) {
  return alike(light(plainAndSmall(join(OUT, `${one}.png`), one), undefined, 6, 10), light(plainAndSmall(join(OUT, `${other}.png`), other), undefined, 6, 10));
}
const results = [];
/** Something that is wrong but does not stop her. It fails the run at the end, so that one run says everything it found. */
const findings = [];
function later(check) {
  try { check(); } catch (error) { findings.push(error); console.error(`FOUND ${error?.stack ?? error}`); }
}
async function step(title, work) {
  const started = Date.now(), before = findings.length, sofar = begunAgain.length, waitedBefore = waitedForTheMac;
  await work();
  const found = findings.length > before, again = begunAgain.slice(sofar), waited = waitedForTheMac - waitedBefore;
  results.push({ title, seconds: Math.round((Date.now() - started) / 1000), ...(waited ? { secondsWaitedForTheMac: waited } : {}), ...(found ? { found: true } : {}), ...Object.fromEntries(again.map(({ key }) => [key, true])) });
  console.log(`${found ? "DONE, WITH A FINDING:" : "PASS"} ${title}${again.length ? ` (begun again once: ${again.map(({ why }) => why).join("; ")})` : ""}${waited ? ` (after waiting ${waited} s for the Mac to have time to spare)` : ""}`);
}

const leaveTheMac = watchTheMac(), journeyBegan = Date.now();
try {
  await step("opens from the home screen and stays open", () => {
    untilTheMacHasTimeToSpare("the app is put on the phone");
    simctl("install", PHONE, app);
    enrolFace();
    staysOpen();
  });

  await step("shows the welcome, Telugu and the help numbers, then sets up and writes a Page", () => {
    const began = Date.now();
    sitting("first-evening", [
      see("Start my own Pages", 90), picture("welcome"),
      go(/తెలుగులో చూడండి.*/), see(te.welcome.title), picture("telugu"),
      { scrollUntilVisible: { element: { text: pattern(te.welcome.help) }, direction: "UP" } }, tap(te.welcome.help), see(te.help.numbers["in-112"].name), picture("telugu-help"),
      tap(te.common.back), go(/^English.*/), see("Her story belongs to her."),
      go("Start my own Pages"), see("Your Pages are kept in an encrypted store on this phone. HerPages has no copy."), go("Continue"),
      write("What should we call you?", "Asha"), go("I'm 18 or older"), go("Continue"), see("What matters most to you now?"), go("Continue"), go("Create my Pages"),
      see("Hello, Asha", 60), goOnATab("Write a Page"), write("Title", "Night train"), writeAndPull(/Write here.*/, `Shared an orange ${CANARY}`), go("Save Page"),
      see(new RegExp(`.*${CANARY}.*`)), picture("page"),
      // With her Page on the screen she leaves for the home screen and comes back. The phone keeps a picture of the app as she leaves.
      { pressKey: "Home" }, waits(4), { launchApp: { appId: APP, stopApp: false, permissions: {} } }, see(new RegExp(`.*${CANARY}.*`)), picture("page-again"),
      tap("Back"), see(/^1 leaf.*/), picture("today"),
    ]);
    for (const name of ["welcome", "telugu", "telugu-help", "page", "page-again", "today"]) show(name);
    // Only looked at and said for now: nothing here can fail the run. Once the app hides her Page from the list of
    // open apps, every sentence below fails it.
    try {
      const wrong = whatThePhoneKept(join(OUT, "page.png"), began, ["Night train", CANARY]);
      // Whatever hides her Page as she leaves has to be gone when she is back.
      const again = sameScreens("page", "page-again");
      console.log(`Back from the home screen, the screen is the Page she left by ${again.toFixed(2)}.`);
      if (!(again >= BACK_AS_IT_WAS)) wrong.push(`Back from the home screen, the screen is not the Page she left (by ${again.toFixed(2)}, and less than ${BACK_AS_IT_WAS} is another screen)`);
      console.log(wrong.length ? `What the check of the pictures the phone kept finds, which will fail the run once the app hides her Page there:\n${wrong.map((sentence) => `  ${sentence}`).join("\n")}` : "The check of the pictures the phone kept finds nothing wrong.");
    } catch (error) {
      console.log(`The look at what the phone kept did not work: ${error?.stack ?? error}`);
    }
    // The notebook is open and her Page is in it. None of it may be readable in the app's files.
    nothingReadable([CANARY, "Night train"]);
  });

  await step("stays locked when somebody else looks at the phone", () => {
    // Somebody else has her phone. Their face is in front of it for the whole sitting, as hers is in the next one.
    const did = sittingWithAFace("not-her", [
      see("Your Pages are locked", 60), tap("Unlock"), { waitForAnimationToEnd: { timeout: 3000 } }, ALLOW,
      // The phone looks, does not know the face, and says so on a sheet of its own that stays until it is answered.
      // While it stands Maestro reads the sheet and not the app, so nothing of hers can be read there either way:
      // what the app shows is looked at when the sheet is gone.
      waitsFor(THE_PHONE_SAYS_NO, 60), { assertNotVisible: "Hello, Asha" }, { assertNotVisible: { text: ".*Night train.*" } }, picture("another-face"),
      // Whoever it is gives up, with "Cancel" on the phone's sheet. (The short wait gives the look for it its full time.)
      { waitForAnimationToEnd: { timeout: 1000 } }, { tapOn: { text: CANCEL_ON_THE_PHONES_SHEET, optional: true } }, { waitForAnimationToEnd: { timeout: 3000 } },
      // A sheet that still stands was not reached by that press. Then they give up the other way: out of the app.
      { runFlow: { when: { visible: THE_PHONE_SAYS_NO }, commands: AWAY_AND_BACK } },
      // The app has its answer now. It says that her Pages are still locked, and they are.
      waitsFor(SAYS_STILL_LOCKED, 20), SHUT, picture("still-locked"),
      // Leaving the app and coming back opens nothing either, and the app does not ask the phone again by itself.
      AWAY_AND_BACK, { waitForAnimationToEnd: { timeout: 2000 } }, SHUT, picture("came-back"),
    ], { whose: "somebody else's", inFront: () => showAFace("not-her", ANOTHER_FACE), shut: true, after: 150 });
    // What the phone offered on the way is in what Maestro did: a step that it could not do is marked there.
    const steps = did.split("\n").map((line) => line.trim()).filter((line) => /(COMPLETED|WARNED|SKIPPED|FAILED)$/.test(line));
    console.log(`What Maestro did in this sitting:\n${steps.map((line) => line.slice(0, 200)).join("\n")}`);
    for (const name of ["another-face", "still-locked", "came-back"]) show(name);
    const words = howItEnded(did, `(Optional) "${THE_PHONE_SAYS_NO}" is visible`), cancel = howItEnded(did, `Tap on (Optional) "${CANCEL_ON_THE_PHONES_SHEET}"`);
    const left = howItEnded(did, `Run flow when "${THE_PHONE_SAYS_NO}" is visible`), still = howItEnded(did, `(Optional) "${SAYS_STILL_LOCKED}" is visible`);
    // By its notes the phone found the face unknown, or the sitting would not have come this far. A person holding the phone has to be told.
    assert.equal(words, "COMPLETED", `The phone found the face unknown, by its own notes, and Maestro did not read "${THE_PHONE_SAYS_NO}" on the screen within a minute (${words}).`);
    console.log(left === "COMPLETED"
      ? `${cancel === "COMPLETED" ? "\"Cancel\" was pressed on the phone's sheet, and the sheet stayed" : `Maestro did not find "Cancel" on the phone's sheet (${cancel})`}. Leaving the app for the home screen took the sheet away, and the app was brought back.`
      : cancel === "COMPLETED" ? `"Cancel" was pressed on the phone's sheet, and the sheet went away.` : `Nothing was pressed on the phone's sheet (${cancel}), and it was gone all the same (${left}).`);
    assert.equal(still, "COMPLETED", `After the phone had refused the face and its question was over, the lock screen did not say within twenty seconds that her Pages are still locked (${still}).`);
    console.log("With the phone's question over, the lock screen said that her Pages are still locked. It was still the lock screen after the app had been left for the home screen and brought back.");
    simctl("terminate", PHONE, APP);
  });

  let words = "";
  await step("is locked the next day, opens for her face, signs in and turns on an encrypted backup", async () => {
    sittingWithAFace("next-day", [
      see("Your Pages are locked", 60), picture("locked"), tap("Unlock"), picture("after-unlock"), { waitForAnimationToEnd: { timeout: 3000 } }, ALLOW,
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
    for (const name of ["locked", "after-unlock", "backup"]) show(name);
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
      // This phone asks for her face, and the app says under Privacy and storage that this is how her Pages open.
      see(/.*Night train.*/), tap("You"), goOnATab(/^Privacy and storage.*/), see(/With this phone's own screen lock.*/), go("Delete everything"), tap("Type DELETE to confirm"), { inputText: "DELETE" }, picture("asked"), { pressKey: "Enter" },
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
  // Whoever reads the run may not be able to open its files: the Mac's notes from beginning to end, thinned.
  const through = theMacThrough(journeyBegan - 1000, Date.now(), 40);
  console.log(through.length ? `The Mac through the journey, ${through.length} of its notes at even distances (${HOW_THE_MAC_IS_NOTED}):\n${through.join("\n")}` : "The Mac noted nothing about itself in this journey.");
  if (waitedForTheMac) console.log(`In all the journey waited ${waitedForTheMac} s for the Mac to have time to spare.`);
  leaveTheMac();
  writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
}
