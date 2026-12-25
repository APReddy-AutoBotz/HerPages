// Drives a real Android build through adb, the way a finger would: find a
// label on screen, scroll to it if needed, tap it. No test code is in the app.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

export const APP = "com.herpages.app";
export const OUT = process.env.EVIDENCE_DIR ?? "android-evidence";
mkdirSync(OUT, { recursive: true });

export function adb(...args) {
  return execFileSync("adb", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}
export const shell = (command) => adb("shell", command);

const decode = (text) =>
  text.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export function screen() {
  let xml = "";
  try {
    xml = adb("exec-out", "uiautomator", "dump", "/dev/tty");
  } catch {
    return [];
  }
  return [...xml.matchAll(/<node ([^>]*?)\/?>/g)].flatMap(([, attributes]) => {
    const get = (name) => decode(new RegExp(` ?${name}="([^"]*)"`).exec(attributes)?.[1] ?? "");
    const bounds = /bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/.exec(attributes)?.slice(1).map(Number);
    if (!bounds || bounds[2] - bounds[0] < 4 || bounds[3] - bounds[1] < 4) return [];
    return [{ text: get("text"), label: get("content-desc"), id: get("resource-id"), type: get("class"), checked: get("checked") === "true", bounds, x: (bounds[0] + bounds[2]) >> 1, y: (bounds[1] + bounds[3]) >> 1 }];
  });
}

const matches = (wanted) => (node) => [node.text, node.label, node.id].some((value) => (wanted instanceof RegExp ? wanted.test(value) : value === wanted));

export async function see(wanted, { timeout = 20_000, scroll = false, filter = () => true } = {}) {
  const until = Date.now() + timeout;
  let nodes = [];
  for (let round = 0; Date.now() < until; round++) {
    nodes = screen();
    const found = nodes.filter(matches(wanted)).filter(filter);
    if (found.length > 0) return found[0];
    // A slow emulator can stall its own launcher. Only HerPages itself has to keep up.
    if (nodes.some((node) => /isn't responding|keeps stopping/.test(node.text) && !node.text.startsWith("HerPages"))) {
      const wait = nodes.find((node) => /^(Wait|Close app)$/.test(node.text));
      if (wait) shell(`input tap ${wait.x} ${wait.y}`);
      await sleep(1500);
      continue;
    }
    if (scroll && round > 0) shell(round % 8 < 5 ? "input swipe 500 1300 500 700 300" : "input swipe 500 700 500 1500 300");
    await sleep(400);
  }
  shot(`failed-${String(wanted)}`);
  const visible = nodes.map((node) => node.text || node.label).filter(Boolean);
  throw new Error(`Did not find ${wanted}. On screen: ${JSON.stringify(visible)}`);
}

export async function gone(wanted, timeout = 10_000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (!screen().some(matches(wanted))) return;
    await sleep(400);
  }
  throw new Error(`Still on screen: ${wanted}`);
}

export async function tap(wanted, options = {}) {
  const node = await see(wanted, { scroll: true, ...options });
  shell(`input tap ${node.x} ${node.y}`);
  await sleep(700);
  return node;
}

export async function type(label, text) {
  await tap(label, { filter: (node) => node.type.endsWith("EditText") });
  // `input text` treats spaces and shell characters specially.
  for (const part of text.match(/.{1,60}/gs) ?? []) shell(`input text '${part.replace(/ /g, "%s").replace(/'/g, "'\\''")}'`);
  await hideKeyboard();
  await sleep(500);
}

const keyboardShown = () => /isVisible=true/.test(shell("dumpsys window InputMethod"));

/**
 * The phone's back button closes an open keyboard first. Pressed before the keyboard has
 * slid in, it would leave the screen instead, so this waits for it.
 */
export async function hideKeyboard() {
  for (let i = 0; i < 12 && !keyboardShown(); i++) await sleep(300);
  if (!keyboardShown()) {
    console.log("No keyboard on screen:", shell("dumpsys input_method | grep -E 'mInputShown|mImeWindowVis' || true").replace(/\s+/g, " "));
    return;
  }
  await sleep(500);
  shell("input keyevent 4");
  for (let i = 0; i < 12 && keyboardShown(); i++) await sleep(300);
}

let count = 0;
export function shot(name) {
  const file = `${OUT}/${String(++count).padStart(2, "0")}-${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 60)}.png`;
  writeFileSync(file, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024 }));
}

export async function launch() {
  shell(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
  await sleep(2500);
}

export const stop = () => shell(`am force-stop ${APP}`);
export { sleep };
