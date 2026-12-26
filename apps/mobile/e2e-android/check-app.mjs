// Reads what was really built into the app: what it may ask the phone for, and that the code
// scanner's reports to Google were left out. A new package can change both without a word.
import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [apk, out] = process.argv.slice(2);
const tools = join(process.env.ANDROID_HOME, "build-tools");
const newest = readdirSync(tools).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1);
const aapt = (...args) => execFileSync(join(tools, newest, "aapt2"), args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const asked = [...aapt("dump", "permissions", apk).matchAll(/uses-permission: name='([^']+)'/g)].map(([, name]) => name).sort();
writeFileSync(out, `${asked.join("\n")}\n`);
console.log(asked.join("\n"));

const EXPECTED = new Set([
  "android.permission.CAMERA", // reading the code on a new phone, asked for at that moment
  "android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE",
  "android.permission.POST_NOTIFICATIONS", "android.permission.RECEIVE_BOOT_COMPLETED", "android.permission.WAKE_LOCK", // reminders on this phone
  "android.permission.USE_BIOMETRIC", "android.permission.USE_FINGERPRINT", // her lock
  "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE", // choosing a photo before Android 13
  "android.permission.DETECT_SCREEN_CAPTURE", "com.herpages.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION",
]);
const problems = asked.filter((name) => !EXPECTED.has(name)).map((name) => `The app asks for ${name}, which nobody planned`);
if (/datatransport[\w.]*(?:TransportBackendDiscovery|JobInfoSchedulerService|AlarmManagerSchedulerBroadcastReceiver)/.test(aapt("dump", "xmltree", "--file", "AndroidManifest.xml", apk))) {
  problems.push("The scanner's reports to Google are back in the app");
}
if (problems.length > 0) throw new Error(problems.join("\n"));
