// A person's first week on a real Android build, offline, with made-up data.
// Usage: node e2e-android/journey.mjs path/to/app.apk
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { te } from "../src/copy/te.ts";
import { alike, fields, light, middleOf, pixelsOfPng, pngOf, sameScreen, unevenness } from "../e2e/pictures.mjs";
import { adb, APP, film, gone, launch, OUT, screen, see, shell, shot, show, sleep, stop, tap, type, useHardwareKeyboard } from "./driver.mjs";

const apk = process.argv[2];
const CANARY = "canary9f3a";
const NAME = "Zephyrine";
/**
 * Her photo in the phone's gallery: six grey fields across and four down, each as light as this list says. No two
 * neighbours are alike, and the picture is like itself by nothing when it is mirrored or turned upside down.
 */
const PHOTO = { described: "The road home", columns: 6, side: 150, lights: [20, 170, 110, 20, 230, 170, 200, 50, 230, 110, 20, 80, 140, 230, 50, 170, 80, 140, 50, 110, 200, 80, 170, 20] };
const HER_PHOTO = 0.9, SAME_SHAPE = 0.05;
/**
 * The field of the phone's own question for her code, once it is as wanted. The question is a window of the phone
 * and not of the app, and its field holds one sign for every digit that was typed.
 */
async function untilTheCodeField(is, otherwise, timeout = 15_000) {
  const until = Date.now() + timeout;
  let nodes = [], field;
  do {
    nodes = screen();
    field = nodes.find((node) => node.type === "android.widget.EditText");
    if (field && is(field)) return field;
    await sleep(300);
  } while (Date.now() < until);
  shot("failed-code-field");
  throw new Error(`${otherwise}. The field of the phone's question ${field ? `holds "${field.text}"` : "is not on the screen"}. On screen: ${JSON.stringify(nodes.map((node) => node.text || node.label).filter(Boolean).slice(0, 30))}`);
}
const results = [];

async function step(title, work) {
  const started = Date.now();
  try {
    await work();
    results.push({ title, ok: true, seconds: Math.round((Date.now() - started) / 1000) });
    console.log(`PASS ${title}`);
  } catch (error) {
    results.push({ title, ok: false, error: String(error) });
    console.error(`FAIL ${title}\n${error?.stack ?? error}`);
    shot(`fail-${title}`);
    show(`fail-${title}`);
    process.exitCode = 1;
    // Nothing works without a notebook. Later steps start again from the first screen, so
    // one run shows every problem there is.
    if (results.length === 1) throw error;
    await reopen();
  }
}

/**
 * The emulator has no screen lock for most of this journey, as many real phones have none. Then one press opens the
 * notebook for whoever holds the phone, and the app says "closed" and "open", never "locked" and "unlock".
 */
const CLOSED = "Your Pages are closed", OPEN = "Open my Pages";
const NO_PHONE_LOCK = /^This phone has no screen lock, so anyone .*/;
// For the picture of the app in the phone's list of open apps. A smaller copy of the screen she left is like that
// screen by nearly 1, and a picture with nothing of it by about 0. One flat colour is uneven by 0, and a screen with
// words by 20 and more.
const SAME_SCREEN = 0.5, FLAT = 6;
// The notebook closes when she comes back after more than a minute away. This is that minute and some seconds more,
// for a slow emulator. A film's picture of a screen is that screen by nearly 1: what it has to see counts from 0.9.
const AWAY_MS = 66_000, SEEN_IN_THE_FILM = 0.9;

async function reopen() {
  stop();
  await launch();
  const first = await see(/^(Unlock|Open my Pages|Start my own Pages)$/, { timeout: 40_000 }).catch(() => null);
  const door = [first?.text, first?.label].find((name) => name === "Unlock" || name === OPEN);
  if (door) await tap(door).catch(() => undefined);
}

function* filesIn(directory) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) yield* filesIn(path);
    else yield path;
  }
}

/** Copies the app's whole private folder off the device and searches every byte. */
function inspect(moment, secrets) {
  const folder = mkdtempSync(join(tmpdir(), "herpages-"));
  adb("pull", `/data/data/${APP}`, folder);
  const found = [];
  const listing = [];
  for (const path of filesIn(folder)) {
    const bytes = readFileSync(path);
    const name = path.slice(folder.length);
    listing.push(`${bytes.length}\t${name}`);
    for (const secret of secrets) {
      if (bytes.includes(secret) || bytes.includes(Buffer.from(secret, "utf16le"))) found.push(`${secret} in ${name}`);
    }
    if (/herpages_vault\.db$/.test(name)) assert.notEqual(bytes.subarray(0, 15).toString("latin1"), "SQLite format 3", "The vault is not encrypted");
    assert.ok(!/ImagePicker|ImageManipulator|encrypted-copies|herpages_restore/.test(name) || bytes.length === 0, `Temporary file left behind: ${name}`);
    if (/\/photos\//.test(name)) assert.notEqual(bytes.subarray(0, 3).toString("hex"), "ffd8ff", "A photo is stored readable");
  }
  writeFileSync(`${OUT}/files-${moment}.txt`, listing.join("\n"));
  assert.ok(listing.some((line) => line.endsWith("herpages_vault.db")), "The vault file was not found");
  assert.deepEqual(found, [], "Readable private text on disk");
}

/**
 * Her photo itself is on the Page, and not only the words beside it. The app offers "Remove: …" for a photo whether
 * or not it can draw it, so that button says nothing about the picture. This waits for a picture that carries her
 * description, and then looks at the screen: no word that the photo cannot be opened, a frame of the photo's own
 * shape, and in it the fields of the photo she chose, each where it was.
 */
async function herPhotoIsOnThePage(name) {
  // A picture is told what it shows; the words beside it are text, and the button to remove it is named otherwise.
  const rows = PHOTO.lights.length / PHOTO.columns, picture = (node) => node.label === PHOTO.described && !node.type.endsWith("TextView");
  const [, down] = shell("wm size").match(/(\d+)x(\d+)/).slice(1).map(Number);
  let frame = await see(PHOTO.described, { scroll: true, filter: picture });
  // All of it on the screen, so that all of it can be looked at: at an edge of the screen a part of it is out of sight.
  for (let round = 0; round < 4 && (frame.bounds[1] < 250 || frame.bounds[3] > down - 150); round++) {
    shell(frame.bounds[1] < 250 ? "input swipe 500 900 500 1300 300" : "input swipe 500 1300 500 900 300");
    await sleep(900);
    frame = screen().find(picture) ?? frame;
  }
  // The frame is there before the photo is decrypted and drawn into it.
  await sleep(1500);
  const nodes = screen(), now = nodes.find(picture) ?? frame, seen = pixelsOfPng(shot(name));
  show(name);
  assert.deepEqual(nodes.filter((node) => /can't be opened/.test(node.text)).map((node) => node.text), [], "What the Page says of her photo");
  const [left, top, right, bottom] = now.bounds, same = alike(light(seen, now.bounds, PHOTO.columns, rows), PHOTO.lights);
  console.log(`Her photo is on the Page at ${now.bounds.join(",")} of a screen ${seen.width} by ${seen.height}, ${right - left} by ${bottom - top}, and it is the photo she chose by ${same.toFixed(2)} (1 is that photo, about 0 has nothing of it).`);
  assert.ok(Math.abs(((right - left) / (bottom - top)) * (rows / PHOTO.columns) - 1) < SAME_SHAPE, `The frame of her photo is ${right - left} by ${bottom - top}, which is not the shape of the photo she chose (${PHOTO.columns} by ${rows})`);
  assert.ok(same >= HER_PHOTO, `What is drawn in the frame of her photo is not the photo she chose (by ${same.toFixed(2)}, and less than ${HER_PHOTO} is another picture or none)`);
}

/**
 * Where the picture of the app that was left last is in the launcher's list of open apps, as far as it is on the
 * screen, or nothing if the launcher names no such picture. The launcher's own name for the picture of an app is
 * "snapshot". The app that was left last is in the middle of the list, and its neighbours reach in from the sides:
 * the one with the most of it on the screen is hers.
 */
function pictureOfTheAppLeftLast(nodes, { width, height }) {
  const onTheScreen = ({ bounds: [left, top, right, bottom] }) => [Math.max(0, left), Math.max(0, top), Math.min(width, right), Math.min(height, bottom)];
  const area = (node) => { const [left, top, right, bottom] = onTheScreen(node); return Math.max(0, right - left) * Math.max(0, bottom - top); };
  const found = nodes.filter((node) => /[:/]snapshot$/.test(node.id)).sort((a, b) => area(b) - area(a))[0];
  return found ? onTheScreen(found) : null;
}

/**
 * A phone keeps a picture of every open app for its list of open apps, and whoever holds the phone can turn to that
 * list without opening the app. She goes to the home screen with something of hers on the screen, and then somebody
 * opens that list. This says what the list shows of it: where the picture of HerPages is, how much it is the screen
 * she left, and how uneven its middle is, which is nothing for one flat colour.
 *
 * It returns what is wrong, one sentence for each thing, and nothing when the picture of HerPages is there, is one
 * flat colour and is not the screen she left. A list that cannot be read is wrong too: it says nothing about her Page.
 */
async function inTheListOfOpenApps(name) {
  const hers = pixelsOfPng(shot(`${name}-as-she-left-it`));
  shell("input keyevent KEYCODE_HOME");
  await sleep(2500);
  shell("input keyevent KEYCODE_APP_SWITCH");
  await sleep(4000);
  const told = (nodes) => JSON.stringify(nodes.map((node) => `${node.id.split("/").pop()}|${node.type.split(".").pop()}|${node.text || node.label}|${node.bounds.join(",")}`));
  // The first times the list is opened, the launcher lays a hint of its own over it, and while the hint is there it
  // tells a reader of the screen about the hint alone. It takes the hint away by itself after some seconds.
  let nodes = screen(), waited = 0;
  const first = told(nodes);
  for (; !pictureOfTheAppLeftLast(nodes, hers) && waited < 30; waited += 3) {
    await sleep(3000);
    nodes = screen();
  }
  const list = pixelsOfPng(shot(`${name}-in-the-list`));
  // What the phone itself says of its open apps, newest first, and the pictures it has kept of them as files.
  let kept = "";
  try { kept = shell("dumpsys activity recents 2>&1 | grep -E 'Recent #|realActivity=' | head -12; ls -la /data/system_ce/0/snapshots/ 2>&1").trim(); } catch (error) { kept = `could not be listed: ${String(error.message).slice(0, 200)}`; }
  // The launcher gives the picture of an app no name. The phone's own list says which app was left last, and that
  // is the app the launcher puts in the middle. Each app in that list has a number, and the phone names its files by it.
  const last = /Recent #\d+: Task\{\S+ #(\d+) type=standard [^}]*\}/.exec(kept);
  let file = "";
  for (const kind of last ? ["_reduced.jpg", ".jpg"] : []) {
    try {
      const bytes = execFileSync("adb", ["exec-out", "cat", `/data/system_ce/0/snapshots/${last[1]}${kind}`], { maxBuffer: 64 * 1024 * 1024 });
      // A JPEG, which this cannot open: it goes into the log as it is, for whoever reads the run.
      if (bytes.length > 0 && bytes.length <= 150_000) file = `PICTURE ${name}-kept-by-the-phone${kind} ${bytes.toString("base64")}`;
    } catch {}
    if (file) break;
  }
  shell("input keyevent KEYCODE_HOME");
  show(`${name}-as-she-left-it`, `${name}-in-the-list`);
  if (file) console.log(file);
  if (waited > 0) console.log(`In the list of open apps the launcher at first showed: ${first}`);
  console.log(`In the list of open apps the launcher shows${waited > 0 ? `, ${waited} s later` : ""}: ${told(nodes)}`);
  console.log(`What the phone has kept of its open apps:\n${kept}`);
  const found = pictureOfTheAppLeftLast(nodes, hers), wrong = [];
  if (!found) return ["The launcher names no picture of an app in its list of open apps, so nothing can be said about what the list shows of her Page"];
  const card = { bounds: found }, [left, top, right, bottom] = card.bounds;
  if (!last?.[0].endsWith(`:${APP}}`)) wrong.push(`The phone's own list of open apps says that the app left last is ${last?.[0] ?? "none"} and not HerPages, so the picture that was looked at may be of another app`);
  const same = sameScreen(list, card.bounds, hers), uneven = unevenness(light(list, middleOf(card.bounds)));
  console.log(`The picture of HerPages in the list of open apps is at ${card.bounds.join(",")} of a screen ${list.width} by ${list.height}. It is the screen she left by ${same.toFixed(2)} (1 is that screen, about 0 has nothing of it), and its middle is uneven by ${uneven.toFixed(1)} (0 is one flat colour; the screen she left is uneven by ${unevenness(light(hers, middleOf([0, 0, hers.width, hers.height]))).toFixed(1)}).`);
  if (right - left < list.width / 4 || bottom - top < list.height / 4) wrong.push(`The picture of an app in the list of open apps is only ${right - left} by ${bottom - top}, too small to say what it shows`);
  if (!(same < SAME_SCREEN)) wrong.push(`The picture of HerPages in the list of open apps is the screen she left (by ${same.toFixed(2)}, and ${SAME_SCREEN} or more counts as that screen)`);
  if (!(uneven < FLAT)) wrong.push(`The picture of HerPages in the list of open apps is not one flat colour (uneven by ${uneven.toFixed(1)}, and ${FLAT} or more is not flat): something is drawn on it`);
  return wrong;
}

/** Three minutes from now by the phone's own clock, with its weekday. */
function soon() {
  const [day, time] = shell("date -d @$(($(date +%s) + 180)) '+%a %H:%M'").trim().split(" ");
  return { day, time };
}

/**
 * How the app is put away and how it comes back to the screen. Each is a different road through the phone, and the
 * phone draws the app at a different moment on each. A way that is `filmedFromLeaving` is filmed from before she
 * leaves; the others from just before the app is asked for.
 */
const WAYS = {
  // She goes to the home screen. Later somebody presses the app's icon.
  "by its icon": { leave: () => shell("input keyevent KEYCODE_HOME"), back: () => launch() },
  // She goes to the home screen. Later somebody opens the list of open apps and presses the picture of the app there.
  "from the list of open apps": {
    leave: () => shell("input keyevent KEYCODE_HOME"),
    async back(size) {
      shell("input keyevent KEYCODE_APP_SWITCH");
      // The first times the list is opened, the launcher lays a hint of its own over it for some seconds.
      let card = null;
      for (let waited = 0; !card && waited < 30; waited += 3) {
        await sleep(3000);
        card = pictureOfTheAppLeftLast(screen(), size);
      }
      assert.ok(card, "The launcher names no picture of an app in its list of open apps, so the app cannot be opened from there");
      shell(`input tap ${Math.round((card[0] + card[2]) / 2)} ${Math.round((card[1] + card[3]) / 2)}`);
    },
  },
  // She lets the screen go dark with the app on it. Later somebody wakes the phone. A phone that asks for nothing
  // has the app on its screen at once then, and a phone with a first screen of its own has it there when that is
  // pushed away. Either way the app comes back in the moment of waking or after it, so this film runs from before
  // the screen goes dark: a film cannot be begun between waking and what the phone draws first.
  "after the screen was dark": {
    filmedFromLeaving: true,
    leave: () => shell("input keyevent KEYCODE_SLEEP"),
    back() {
      // What the phone holds of the app's window while it is dark, for whoever reads the run.
      console.log(`While the screen is dark, the phone says of the app's window: ${shell("dumpsys window windows").split(/(?=^\s*Window #\d+ )/m).filter((one) => one.includes(`${APP}/`)).map((one) => `${/Window\{[^}]*\}/.exec(one)?.[0] ?? "a window"} ${/mHasSurface=\w+/.exec(one)?.[0] ?? "(it does not say whether it has a surface)"}`).join("; ") || "nothing"}`);
      shell("input keyevent KEYCODE_WAKEUP");
      shell("wm dismiss-keyguard");
    },
    last() {
      shell("input keyevent KEYCODE_WAKEUP");
      shell("wm dismiss-keyguard");
    },
  },
};
/** Which way up a film's pictures come from this phone. Learned from the first film, which has to see her Page. */
let upright = null;

/**
 * Somebody else picks up the unlocked phone some minutes after she put it down, and HerPages comes to the screen.
 * The notebook closes then, because she was away for more than a minute. But the app learns that somebody is back
 * only when it is on the screen again, and the phone draws the app before it tells it so. What it draws must not be
 * the screen she left. A film of the screen says whether it is, picture by picture.
 *
 * The film is first tried on what it has to see: she goes to the home screen and comes straight back, and her Page
 * is on the screen again. That also says that the cover over her screens goes when she herself comes back. Then she
 * stays away for longer than the minute, the app comes back to the screen in the way that was asked for, and every
 * picture of the film from that moment on is compared with the screen she left.
 *
 * It returns what is wrong, one sentence for each thing, and nothing when the film sees what it has to see, begins
 * before the app is on the screen, ends with the closed notebook, and has no picture of the screen she left. A film
 * that cannot be read is wrong too: it says nothing.
 */
async function whenTheAppIsOpenedLater(name, how) {
  const way = WAYS[how], whole = pixelsOfPng(shot(`${name}-as-she-left-it`));
  const coarsely = (picture) => light(picture, undefined, 6, 10), hers = coarsely(whole);
  const upsideDown = ({ width, height, channels, pixels }) => {
    const turned = Buffer.alloc(pixels.length), row = width * channels;
    for (let y = 0; y < height; y++) pixels.copy(turned, y * row, (height - 1 - y) * row, (height - y) * row);
    return { width, height, channels, pixels: turned };
  };
  // Fewer shades, as for the small copies of screenshots, so that a picture of a film fits in the log.
  const inTheLog = (as, picture) => console.log(`PICTURE ${as} ${pngOf({ ...picture, pixels: picture.pixels.map((shade) => Math.min(255, Math.round(shade / 8) * 8)) }).toString("base64")}`);
  const told = (film) => (film.said ? ` The filming said: ${film.said.slice(0, 600)}` : "");

  // A film of what happens, which ends also when that goes wrong: a film that is left running holds the journey up.
  const filmed = async (happens) => {
    const taking = await film();
    try {
      await happens();
    } catch (error) {
      await taking.stop();
      throw error;
    }
    return taking.stop();
  };

  // The pictures of a film from one moment on, each with how much it is the screen she left and, where that is
  // known, the closed notebook. The screen she left: enough like it, and more like it than like the closed notebook.
  const lookedAt = (picture, since, closed) => {
    const turned = upright(picture), cells = coarsely(turned), middle = middleOf([0, 0, turned.width, turned.height]);
    // A picture whose middle is one flat colour shows nothing at all, and it is told apart by that colour.
    const colour = unevenness(light(turned, middle)) < FLAT ? colourOf(turned, middle) : null;
    return { after: (picture.at - since) / 1000, hers: alike(cells, hers), closed: closed ? alike(cells, closed) : 0, colour, picture: turned };
  };
  const from = (pictures, since, closed) => pictures.filter((picture) => picture.at >= since).map((picture) => lookedAt(picture, since, closed));
  const colourOf = ({ width, channels, pixels }, [left, top, right, bottom]) => {
    const sum = [0, 0, 0];
    let count = 0;
    for (let y = top; y < bottom; y += 4) {
      for (let x = left; x < right; x += 4, count++) sum.forEach((_, part) => (sum[part] += pixels[(y * width + x) * channels + part]));
    }
    return `#${sum.map((part) => Math.round(part / count).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
  };
  const isHers = (one) => one.hers >= SAME_SCREEN && one.hers > one.closed;
  const what = (one) => (isHers(one) ? "the screen she left" : one.closed >= SEEN_IN_THE_FILM ? "the closed notebook" : one.colour ? `one plain colour, ${one.colour}` : "another screen");
  // One line for each stretch of a film in which the screen stayed what it was, and a picture of its beginning.
  const tell = (as, seen) => {
    const stretches = [];
    for (const one of seen) {
      const now = stretches.at(-1);
      if (now && now.what === what(one)) Object.assign(now, { to: one.after, pictures: now.pictures + 1, most: Math.max(now.most, one.hers), closed: Math.max(now.closed, one.closed) });
      else stretches.push({ what: what(one), from: one.after, to: one.after, pictures: 1, most: one.hers, closed: one.closed, first: one.picture });
    }
    stretches.forEach((stretch, i) => {
      console.log(`  ${stretch.from.toFixed(2)} s to ${stretch.to.toFixed(2)} s: ${stretch.pictures} ${stretch.pictures === 1 ? "picture" : "pictures"} of ${stretch.what} (the screen she left by ${stretch.most.toFixed(2)} at most, the closed notebook by ${stretch.closed.toFixed(2)})`);
      if (i < 8) inTheLog(`${as}-${i + 1}-${stretch.what.replace(/[^a-z0-9]+/gi, "-")}`, stretch.first);
    });
  };

  // What the film has to see, once. She leaves and comes straight back, and her Page is there again.
  if (!upright) {
    let since = 0;
    const atOnce = await filmed(async () => {
      shell("input keyevent KEYCODE_HOME");
      await sleep(2500);
      since = Date.now();
      await launch();
      await see(new RegExp(CANARY), { timeout: 20_000 });
      await sleep(1000);
    });
    const last = atOnce.pictures.at(-1);
    if (!last) return [`The film of her coming straight back has no picture, so no film says anything about what is on the screen.${told(atOnce)}`];
    // The phone may hand over a picture from the top row down or from the bottom row up.
    const [fromTheTop, fromTheBottom] = [alike(coarsely(last), hers), alike(coarsely(upsideDown(last)), hers)];
    console.log(`The film of her coming straight back has ${atOnce.pictures.length} pictures, each ${last.width} by ${last.height}. Its last one is the screen she left by ${fromTheTop.toFixed(2)} read from the top and by ${fromTheBottom.toFixed(2)} read from the bottom (1 is that screen, about 0 has nothing of it).${told(atOnce)}`);
    if (!(Math.max(fromTheTop, fromTheBottom) >= SEEN_IN_THE_FILM)) {
      inTheLog(`${name}-film-of-coming-straight-back`, last);
      return [`The film does not see her Page when it is on the screen: after she came straight back, its last picture is the screen she left by ${Math.max(fromTheTop, fromTheBottom).toFixed(2)} only (${SEEN_IN_THE_FILM} or more counts as seen), so it says nothing about what is on the screen later`];
    }
    upright = fromTheBottom > fromTheTop ? upsideDown : (picture) => picture;
    // What was on the screen between the home screen and her Page, for whoever wants to know what she herself sees.
    console.log("From the moment the app was asked for (the moments are those at which a picture reached this computer):");
    tell(`${name}-film-straight-back`, from(atOnce.pictures, since, null));
  }

  // Now she is away for longer than the notebook stays open without her, and then the app comes back to the screen.
  let since = 0, closed = null, later = null;
  const comesBack = async () => {
    since = Date.now();
    await way.back(whole);
    await see(CLOSED, { timeout: 40_000 });
    await sleep(1000);
    closed = coarsely(pixelsOfPng(shot(`${name}-closed-after-it`)));
  };
  if (way.filmedFromLeaving) {
    later = await filmed(async () => {
      await way.leave();
      await sleep(AWAY_MS);
      await comesBack();
    });
  } else {
    await way.leave();
    await sleep(AWAY_MS);
    later = await filmed(comesBack);
  }
  show(`${name}-as-she-left-it`, `${name}-closed-after-it`);
  const seen = from(later.pictures, since, closed);
  // A film has a picture whenever the screen changes. So the last picture from before that moment is what stood on
  // the screen when it began, and what the screen shows if it is lit before anything new is drawn.
  const stood = later.pictures.filter((picture) => picture.at < since).slice(-1).map((picture) => lookedAt(picture, since, closed))[0];
  if (stood) {
    console.log(`When the app was asked back ${how}, the last picture the phone had put on its screen was ${(-stood.after).toFixed(2)} s old: ${what(stood)} (the screen she left by ${stood.hers.toFixed(2)}, the closed notebook by ${stood.closed.toFixed(2)})`);
    inTheLog(`${name}-film-later-0-stood-there`, stood.picture);
  }
  if (seen.length === 0) return [`The film of the app coming back ${how}, ${AWAY_MS / 1000} s after she left, has no picture from the moment that began (${later.pictures.length} before it), so it says nothing about what was on the screen.${told(later)}`];
  console.log(`The film of the app coming back ${how}, ${AWAY_MS / 1000} s after she left, has ${seen.length} ${seen.length === 1 ? "picture" : "pictures"} from the moment that began:${told(later)}`);
  tell(`${name}-film-later`, seen);
  const wrong = [], again = seen.filter(isHers), after = again.length > 0 ? seen[seen.indexOf(again.at(-1)) + 1] : null;
  if (stood && isHers(stood)) wrong.push(`When the app was asked back ${how}, more than a minute after she left, the screen she left was still the last picture the phone had put on its screen (by ${stood.hers.toFixed(2)}, and ${SAME_SCREEN} or more counts as that screen): whatever lights the screen before the app draws anew shows it`);
  // The film saw how the app came to the screen only if it began before that: with the screen that was there first.
  if (what(seen[0]) === "the closed notebook") wrong.push(`The film of the app coming back ${how} begins with the closed notebook (its first picture is that screen by ${seen[0].closed.toFixed(2)}), so it began too late to say what was on the screen before`);
  // The film ran to the end of what happened only if its last picture is the closed notebook that was then on the screen.
  if (!(seen.at(-1).closed >= SEEN_IN_THE_FILM)) wrong.push(`The film of the app coming back ${how} does not end with the closed notebook that was on the screen (its last picture is that screen by ${seen.at(-1).closed.toFixed(2)}, and ${SEEN_IN_THE_FILM} or more counts as that screen), so it may have ended too early`);
  if (again.length > 0) wrong.push(`When the app comes back ${how}, more than a minute after she left, the screen she left is on the screen again before the notebook closes: ${again.length} of ${seen.length} ${seen.length === 1 ? "picture" : "pictures"} of the film ${again.length === 1 ? "is" : "are"} that screen (by ${Math.max(...again.map((one) => one.hers)).toFixed(2)} at most, and ${SAME_SCREEN} or more counts as that screen), from ${again[0].after.toFixed(2)} s after that began ${after ? `until another picture came at ${after.after.toFixed(2)} s` : "to the end of the film"}`);
  return wrong;
}

const words = [];
try {
  adb("install", "-r", apk);
  const asks = shell(`dumpsys package ${APP}`).split(/install permissions:|runtime permissions:/)[0].match(/[\w.]+\.(?:permission|launcher)\.[\w.]+/g) ?? [];
  console.log("The app may ask for:", [...new Set(asks)].join(", "));
  assert.deepEqual(asks.filter((name) => /LOCATION|CONTACTS|RECORD_AUDIO|EXACT_ALARM|ALERT_WINDOW|C2D|c2dm|badge|launcher/i.test(name)), [], "The app asks for something it does not need");
  assert.match(shell(`dumpsys package ${APP}`), /android\.permission\.CAMERA: granted=false/, "The camera is allowed before she was asked");
  adb("root");
  await sleep(3000);
  adb("wait-for-device");
  shell("cmd connectivity airplane-mode enable");
  shell("mkdir -p /sdcard/Documents /sdcard/Pictures");
  const road = join(mkdtempSync(join(tmpdir(), "herpages-photo-")), "road.png");
  writeFileSync(road, pngOf(fields(PHOTO.lights, PHOTO.columns, PHOTO.side)));
  adb("push", road, "/sdcard/Pictures/road.png");
  shell("content call --uri content://media --method scan_volume --arg external_primary");
  useHardwareKeyboard();
  shell("logcat -c");

  await step("sets up offline", async () => {
    await launch();
    await see("Start my own Pages", { timeout: 60_000 });
    shot("welcome");
    await tap("Start my own Pages");
    await see("Your Pages are kept in an encrypted store on this phone. HerPages has no copy.");
    // This phone has no screen lock, and she is told before she writes anything.
    await see(NO_PHONE_LOCK);
    shot("no-phone-lock");
    await tap("Continue");
    await type("What should we call you?", NAME);
    await tap("I'm 18 or older");
    await tap("Continue");
    await see("What matters most to you now?");
    await tap("Making things");
    shot("matters");
    await tap("Continue");
    await tap("Rise");
    shot("chapter");
    await tap("Create my Pages");
    await see(`Hello, ${NAME}`, { timeout: 40_000 });
    shot("today");
  });

  await step("writes a Page and finds it by a word", async () => {
    await tap("Write a Page");
    await type("Title", "Night train");
    await type("Write here", `Shared a blanket ${CANARY}`);
    await tap("Save Page");
    await see(new RegExp(CANARY));
    await see("On this device", { scroll: true });
    shot("page");
    await tap("Back");
    // The Page is the first leaf, and the plant names it.
    await tap(/^1 leaf\b/);
    await see(/^Leaf 1\. Page, /);
    shot("plant");
    await tap("Back");
    await tap("My Pages");
    await type("Search your Pages", "blanket");
    await see("Night train");
  });

  await step("adds a photo from the gallery", async () => {
    await tap("My Pages");
    await tap("Night train");
    await tap("Add a photo");
    await tap(/^(Photo|Image)\b/i, { timeout: 40_000, scroll: false });
    await type("Describe this photo", PHOTO.described);
    await tap("Add to this Page");
    await see(`Remove: ${PHOTO.described}`, { scroll: true });
    await herPhotoIsOnThePage("photo");
    await tap("Back");
  });

  await step("keeps her Page out of the phone's list of open apps", async () => {
    await tap("My Pages");
    await tap("Night train");
    await see(new RegExp(CANARY));
    // Somebody else has the phone now, and it is not locked. They do not open HerPages: they open the list of open apps.
    assert.deepEqual(await inTheListOfOpenApps("page"), [], "What the phone's list of open apps shows of her Page");
    await reopen();
    await see(`Hello, ${NAME}`, { timeout: 40_000 });
  });

  // Somebody else has the phone now, minutes after she put it down, and HerPages comes back to the screen.
  for (const how of Object.keys(WAYS)) {
    await step(`shows nothing of her Page when the app comes back ${how} after more than a minute away`, async () => {
      await tap("My Pages");
      await tap("Night train");
      await see(new RegExp(CANARY));
      try {
        assert.deepEqual(await whenTheAppIsOpenedLater(`page-later-${how.replace(/ /g, "-")}`, how), [], `What is on the screen when the app comes back ${how}`);
      } finally {
        // Whatever happened, the next step needs a phone that is awake and shows no screen of its own.
        WAYS[how].last?.();
      }
      await reopen();
      await see(`Hello, ${NAME}`, { timeout: 40_000 });
    });
  }

  await step("shows nothing of her Page when she left with a question of the app open on it", async () => {
    await tap("My Pages");
    await tap("Night train");
    await see(new RegExp(CANARY));
    // The phone draws a question of the app in a window of its own, above her Page.
    await tap("Delete");
    await see("Delete this Page?");
    assert.deepEqual(await whenTheAppIsOpenedLater("page-later-with-a-question", "by its icon"), [], "What is on the screen when the app comes back and a question was open");
    await reopen();
    await see(`Hello, ${NAME}`, { timeout: 40_000 });
  });

  await step("reminds her without saying of what, also while locked", async () => {
    await tap("You");
    await tap("Routines");
    await tap("Add a routine");
    // The phone's own Back closes the form and stays on Routines.
    await see("What is it?");
    shell("input keyevent 4");
    await tap("Add a routine");
    await type("What is it?", `Clinic ${CANARY}`);
    const { day, time } = soon();
    await tap(day);
    await type("What time?", time);
    await tap("Save routine");
    await tap("Remind me on this phone");
    await tap(/^allow$/i, { scroll: false });
    await see("Remind me on this phone", { filter: (node) => node.checked, scroll: true });
    shot("reminder-on");
    // Off to the home screen for longer than a minute, which also locks the Pages.
    shell("input keyevent 3");
    const until = Date.now() + 6 * 60_000;
    const waiting = () => shell("dumpsys notification --noredact").split("NotificationRecord(").filter((part) => part.includes(`pkg=${APP}`)).join("");
    let shown = "";
    while (!shown.includes("You planned something for about now.")) {
      assert.ok(Date.now() < until, `No reminder came. Planned: ${shell(`dumpsys alarm | grep ${APP} | head -5`)}`);
      await sleep(5000);
      shown = waiting();
    }
    assert.ok(!shown.includes(CANARY) && !shown.includes("Clinic"), "The reminder says what the routine is");
    shell("cmd statusbar expand-notifications");
    await sleep(1500);
    shot("reminder");
    await tap("You planned something for about now.", { scroll: false });
    await see(CLOSED, { timeout: 40_000 });
    await tap(OPEN);
    await see(/^(Today|Routines)$/, { timeout: 40_000 });
  });

  await step("keeps an unfinished Page when Android kills the app", async () => {
    await tap("Today");
    await tap("Write a Page");
    await type("Write here", `Half a thought ${CANARY}`);
    await sleep(1500);
    stop();
    await launch();
    await see(CLOSED, { timeout: 40_000 });
    // Closed is not locked on this phone, and the screen says so where she decides whether to open.
    await see(NO_PHONE_LOCK);
    assert.ok(!screen().some((node) => [node.text, node.label].some((said) => said === "Your Pages are locked" || said === "Unlock")), "The screen calls the Pages locked on a phone without a screen lock");
    shot("locked");
    assert.ok(!screen().some((node) => node.text.includes(NAME)));
    await tap(OPEN);
    await tap("Carry on writing", { timeout: 40_000 });
    await see(new RegExp(`Half a thought ${CANARY}`));
    await tap("Discard it");
    await tap("Back");
  });

  await step("moves, with the phone's animations on", async () => {
    const scales = (value) => ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"].forEach((name) => shell(`settings put global ${name} ${value}`));
    scales(1);
    try {
      stop();
      await launch();
      await see(CLOSED, { timeout: 40_000 });
      await see("plant", { timeout: 40_000 });
      shot("locked");
      shell(`dumpsys gfxinfo ${APP} reset`);
      const { x, y } = await see(OPEN);
      shell(`input tap ${x} ${y}`);
      for (let i = 0; i < 3; i++) shot(`opening-${i}`);
      await see(`Hello, ${NAME}`, { timeout: 40_000 });
      await see("plant");
      shot("grown");
      console.log(shell(`dumpsys gfxinfo ${APP}`).split("\n").filter((line) => /Total frames|Janky frames:|percentile/.test(line)).join("; "));
      await tap("My Pages");
      shot("my-pages");
      await tap("Today");
    } finally {
      scales(0);
      stop();
      await reopen();
    }
  });

  await step("shows recovery words once and checks them", async () => {
    await tap("You");
    await tap("Privacy and storage");
    await tap(/^Encrypted copy/);
    await tap("Show my words");
    await see("word-1");
    for (let i = 1; i <= 24; i++) words.push((await see(`word-${i}`, { scroll: true })).text);
    assert.ok(words.every((word) => /^[a-z]+$/.test(word)));
    await tap("I've written them down");
    await see("Check what you wrote");
    const asked = screen().filter((node) => node.type.endsWith("EditText")).map((node) => node.label);
    assert.equal(asked.length, 3);
    for (const label of asked) await type(label, words[Number(label.replace(/\D/g, "")) - 1]);
    await tap("Check words");
    await see(/Your recovery words were checked/);
  });

  await step("saves an encrypted copy to a folder", async () => {
    await tap("Make a copy");
    await see(/The copy is ready: 1 Page, 1 photo/, { timeout: 60_000 });
    await tap("Save to a folder");
    await tap(/^use this folder$/i, { scroll: false });
    await tap(/^allow$/i, { scroll: false });
    await see(/Copy saved/, { timeout: 30_000 });
    shot("copy-saved");
    const copy = shell("cat /sdcard/Documents/herpages-*.herpages");
    assert.match(copy, /24 recovery words/);
    for (const secret of [CANARY, NAME, "Night train", "The road home"]) assert.ok(!copy.includes(secret), `${secret} is readable in the copy`);
  });

  await step("leaves nothing readable on the phone", async () => {
    // The locked copy waits in the app's cache only while its own screen is open.
    await tap("Back");
    await see(/^Encrypted copy/);
    inspect("while-open", [CANARY, NAME, "Night train", "The road home", words.slice(0, 3).join(" ")]);
    stop();
    await launch();
    await see(CLOSED, { timeout: 40_000 });
    inspect("while-locked", [CANARY, NAME, "Night train", "The road home", words.slice(0, 3).join(" ")]);
    // Reading the screen for this test makes Android's own test tool log the items that are
    // scrolled out of sight. Nobody runs that tool on a real phone, so only its lines are set aside.
    const readable = shell("logcat -d -v threadtime").split("\n").filter((line) => [CANARY, NAME, "Night train"].some((secret) => line.includes(secret)));
    const leaks = readable.filter((line) => !/^\S+ \S+ +\d+ +\d+ [A-Z] AccessibilityNodeInfoDumper *:/.test(line));
    console.log(`Lines in the device log with her words: ${readable.length - leaks.length} from the test tool, ${leaks.length} from anything else`);
    const aside = readable.find((line) => !leaks.includes(line));
    if (aside) console.log("One from the test tool:", aside.slice(0, 400));
    assert.deepEqual(leaks, [], "Private text is in the device log");
  });

  await step("restores on a clean install with only the file and the words", async () => {
    assert.equal(words.length, 24, "There are no recovery words to restore with");
    adb("uninstall", APP);
    adb("install", apk);
    await launch();
    await tap(/^Open a saved copy/, { timeout: 60_000 });
    await tap("Choose the file");
    await tap(/^herpages-.*/, { timeout: 40_000 });
    await see(/^Chosen: herpages-/);
    await type("Your 24 recovery words", words.join(" "));
    await tap("Open the copy");
    await see(`Hello, ${NAME}`, { timeout: 60_000 });
    await tap("My Pages");
    await tap("Night train");
    await see(new RegExp(CANARY));
    await see(`Remove: ${PHOTO.described}`, { scroll: true });
    await herPhotoIsOnThePage("restored");
    await tap("Back");
  });

  await step("says plainly that a phone without a screen lock opens for anyone, asks for the phone's own lock once there is one, and stays locked for a wrong code", async () => {
    // Without a screen lock: one press, and the app says so under Privacy and storage too.
    await tap("You");
    await tap("Privacy and storage");
    await see(/^With one press\. This phone has no screen lock, so anyone holding it can open your Pages\..*/, { scroll: true });
    shot("opens-for-anyone");
    await tap("Back");
    await see("Close my Pages", { scroll: true });
    // She sets a code in the phone's settings. From then on the phone asks, and the words change with it.
    shell("locksettings set-pin 1234");
    try {
      stop();
      await launch();
      await see("Your Pages are locked", { timeout: 40_000 });
      assert.ok(!screen().some((node) => /no screen lock|Your Pages are closed|Open my Pages/.test(`${node.text} ${node.label}`)), "The screen still speaks of a phone without a screen lock");
      await tap("Unlock");
      await sleep(2000);
      shot("phone-lock");
      // Somebody who does not know her code tries one. The phone's question takes the four digits, does not accept
      // them, and stays: its field is as empty as before. What the phone says about it stands for three seconds
      // only, so that is read if it can be, and the field is what counts. No picture is taken of it: Android puts
      // its own question on a window that cannot be photographed, and the picture above comes out black.
      const empty = (await untilTheCodeField(() => true, "The phone did not ask for her code")).text;
      shell("input text 0000");
      const typed = await untilTheCodeField((field) => field.text !== empty, "Four digits were typed and the phone's question did not take them");
      assert.equal([...typed.text].length, 4, `After four digits the field of the phone's question holds "${typed.text}"`);
      shell("input keyevent 66");
      await sleep(600);
      const said = screen().find((node) => /wrong|incorrect/i.test(`${node.text} ${node.label}`));
      await untilTheCodeField((field) => field.text === empty, "The phone's question did not come back empty after a wrong code");
      console.log(said ? `After a wrong code the phone said "${said.text || said.label}".` : "What the phone said after a wrong code was not on the screen when it was read.");
      assert.ok(!screen().some((node) => `${node.text} ${node.label}`.includes(NAME)), "Her name is on the screen after a wrong code");
      // Whoever it is gives up at the phone's question: nothing opens.
      shell("input keyevent 4");
      await sleep(1500);
      await see("Your Pages are locked");
      await see("Still locked. Try again when you're ready.");
      assert.ok(!screen().some((node) => node.text.includes(NAME)), "Her name is on the screen although the phone's question was not answered");
      await tap("Unlock");
      await sleep(2000);
      shell("input text 1234");
      shell("input keyevent 66");
      await see(`Hello, ${NAME}`, { timeout: 40_000 });
      await tap("You");
      await see("Lock my Pages", { scroll: true });
      await tap("Privacy and storage");
      await see(/^With this phone's own screen lock: your face, your fingerprint or your code\..*/, { scroll: true });
      await tap("Back");
    } finally {
      // The steps after this one expect the phone as it was.
      shell("locksettings clear --old 1234");
    }
  });

  await step("deletes everything, files and key included", async () => {
    await tap("You");
    await tap("Privacy and storage");
    await tap("Delete everything");
    await type("Type DELETE to confirm", "DELETE");
    const buttons = screen().filter((node) => node.label === "Delete everything");
    const last = buttons.at(-1);
    shell(`input tap ${last.x} ${last.y}`);
    await see("Start my own Pages", { timeout: 40_000 });
    const left = shell(`ls -R /data/data/${APP}/files`);
    assert.ok(!/herpages_vault|\.photo/.test(left), left);
    stop();
    await launch();
    await see("Start my own Pages", { timeout: 40_000 });
  });

  await step("reads Telugu before there is a notebook", async () => {
    await tap(/^తెలుగులో చూడండి/);
    await see(te.welcome.title);
    shot("telugu");
    await tap(te.welcome.help);
    await see(te.help.numbers["in-181"].name, { scroll: true });
    shot("telugu-help");
    await tap(te.common.back);
    await tap(/^English/);
    await see("Her story belongs to her.");
  });

  await step("opens help and hands over to the dialler", async () => {
    await tap("I need help now");
    await tap("Call 181, Women Helpline");
    await tap("Call 181");
    await gone("Help");
    assert.match(shell("dumpsys activity activities | grep -i resumed"), /dialer|contacts|telecom/i);
    shot("dialler");
  });
} catch {
  process.exitCode = 1;
} finally {
  // How it looks on this phone, for whoever reads the run.
  show("welcome", "today", "page", "plant", "locked", "opening-1", "grown", "my-pages", "telugu");
  writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
  try {
    writeFileSync(`${OUT}/logcat.txt`, execFileSync("adb", ["logcat", "-d", "-t", "3000"], { maxBuffer: 64 * 1024 * 1024 }));
  } catch {}
}
