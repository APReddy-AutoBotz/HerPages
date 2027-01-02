import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SIGN_IN_PORT, throughGoBetween } from "./go-between.js";
import { FOLDER, ownerSettings, PleaseFix, readValues, ROOT } from "./settings.js";

/** The Android tools, wherever Android Studio put them on this computer. */
export function findAdb(env: Record<string, string | undefined> = process.env, there = existsSync, platform: string = process.platform): string {
  const file = platform === "win32" ? "adb.exe" : "adb";
  const homes = [env.ANDROID_HOME, env.ANDROID_SDK_ROOT, env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Android/Sdk"), env.HOME && join(env.HOME, "Android/Sdk"), env.HOME && join(env.HOME, "Library/Android/sdk")];
  return homes.filter((home) => home !== undefined && home !== "").map((home) => join(home!, "platform-tools", file)).find((path) => there(path)) ?? file;
}

/**
 * What the app is built with. For a project of made-up people the app signs in through the
 * go-between on this computer, because the project's own email refuses a made-up address.
 */
export function phoneSettings(values: Record<string, string>, madeUpOnly: boolean): { values: Record<string, string>; ports: string[] } {
  const { EXPO_PUBLIC_HERPAGES_API: api } = values;
  if (!api) throw new PleaseFix("Run \"pnpm project:setup\" first.");
  const { hostname, port } = new URL(api);
  const local = hostname === "127.0.0.1";
  return {
    values: { ...values, ...(madeUpOnly ? { EXPO_PUBLIC_SIGN_IN_URL: `${throughGoBetween()}/auth/v1` } : {}) },
    ports: [...(local ? [port] : []), ...(madeUpOnly ? [String(SIGN_IN_PORT)] : [])],
  };
}

/** Points the phone app at the project, and lets a phone on a cable reach the API on this computer. */
export function phone(say: (line: string) => void, folder = FOLDER, mobile = join(ROOT, "apps/mobile")) {
  const { madeUpOnly } = ownerSettings(folder);
  const { values, ports } = phoneSettings(readValues("phone.env", folder), madeUpOnly);
  if (ports.length > 0) {
    const adb = findAdb();
    let devices: string;
    try {
      devices = execFileSync(adb, ["devices"], { encoding: "utf8" });
    } catch {
      throw new PleaseFix("The Android tools were not found. Install Android Studio with the SDK, or set ANDROID_HOME, and run this again.");
    }
    const ready = devices.split("\n").slice(1).filter((line) => /\tdevice\s*$/.test(line)).map((line) => line.split("\t")[0]!);
    if (ready.length === 0) {
      throw new PleaseFix("No phone is ready. Switch on USB debugging on the phone, connect it by cable and allow this computer when the phone asks.");
    }
    // Through the cable, 127.0.0.1 on the phone becomes this computer. Nothing is opened to the network.
    for (const device of ready) for (const port of ports) execFileSync(adb, ["-s", device, "reverse", `tcp:${port}`, `tcp:${port}`]);
    say(`${ready.length} phone${ready.length > 1 ? "s" : ""} can now reach the API on this computer. Do this again whenever the cable was out.`);
  }
  // These are public: they are inside the app. Nothing secret is written here.
  writeFileSync(join(mobile, ".env.local"), `${Object.entries(values).map(([key, value]) => `${key}=${value}`).join("\n")}\n`);
  say("The app will be built with this project's address. To go back to the app without a service, delete apps/mobile/.env.local.");
  if (madeUpOnly) say("Signing in on the phone: type any address ending in @example.com. The code appears in the window where \"pnpm project:try\" runs.");
  say("Keep \"pnpm project:try\" running in another window, then: pnpm --filter @herpages/mobile android --device");
}
