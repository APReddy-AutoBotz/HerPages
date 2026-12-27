// @ts-expect-error The app is checked without the types of Node, so that nothing of Node gets into it unseen. This test alone loads a file the way the build does.
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { wholeAppIsPrivate } from "./whole-app-private";

const plugin = createRequire(import.meta.url)("../../plugins/nothing-of-hers-in-the-list-of-open-apps.js") as { forTheIphone(contents: string): string; forAndroid(contents: string): string };

describe("which phones make the whole app a window that cannot be photographed", () => {
  it("is Android before 13, where the phone knows no other way to keep an app out of its list of open apps", () => {
    expect(wholeAppIsPrivate("android", 32)).toBe(true);
    expect(wholeAppIsPrivate("android", 24)).toBe(true);
    expect(wholeAppIsPrivate("android", "31")).toBe(true);
  });
  it("is not Android 13 and later, nor an iPhone, nor a browser", () => {
    expect(wholeAppIsPrivate("android", 33)).toBe(false);
    expect(wholeAppIsPrivate("android", 36)).toBe(false);
    expect(wholeAppIsPrivate("ios", "26.5")).toBe(false);
    expect(wholeAppIsPrivate("web", undefined)).toBe(false);
  });
  it("takes an Android that does not say its number for an old one", () => {
    expect(wholeAppIsPrivate("android", undefined)).toBe(true);
    expect(wholeAppIsPrivate("android", "not a number")).toBe(true);
  });
});

// The parts of the apps' own start-up code that the plugin holds on to, as `expo prebuild` writes them.
const APP_DELEGATE = `@main
class AppDelegate: ExpoAppDelegate {
  var window: UIWindow?

  public override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  // Linking API
  public override func application(
    _ app: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return true
  }
}
`;
const MAIN_ACTIVITY = `package com.herpages.app

import android.os.Build
import android.os.Bundle

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}
`;

describe("what the plugin writes into the apps' own start-up code", () => {
  it("lays a cover over the iPhone app as it leaves the screen, before the phone takes its picture, and takes it off in front", () => {
    const written = plugin.forTheIphone(APP_DELEGATE);
    const leaves = written.indexOf("func applicationDidEnterBackground"), covered = written.indexOf("window.addSubview(cover)"), handsOn = written.indexOf("super.applicationDidEnterBackground(application)");
    expect(leaves).toBeGreaterThan(0);
    expect(covered).toBeGreaterThan(leaves);
    expect(handsOn).toBeGreaterThan(covered);
    expect(written).toContain("func applicationDidBecomeActive");
    expect(written).toContain("removeFromSuperview()");
    expect(written).not.toMatch(/animate/i);
    // A cover that lets her Page show through would be none.
    expect(written).toContain("if (cover.backgroundColor?.cgColor.alpha ?? 0) < 1 { cover.backgroundColor = .systemBackground }");
    expect(written.indexOf("coversOfHerPages")).toBeLessThan(written.indexOf("// Linking API"));
  });
  it("asks the iPhone for a moment more as the app leaves the screen, and always gives that moment back", () => {
    const written = plugin.forTheIphone(APP_DELEGATE);
    const asked = written.indexOf("application.beginBackgroundTask("), handsOn = written.indexOf("super.applicationDidEnterBackground(application)");
    expect(asked).toBeGreaterThan(written.indexOf("func applicationDidEnterBackground"));
    expect(handsOn).toBeGreaterThan(asked);
    // Given back after two seconds, or earlier if the iPhone says that the time is up. Never asked for twice at once.
    expect(written).toContain("expirationHandler: { [weak self] in self?.theAppsOwnCoverHadItsTime() }");
    expect(written).toContain("DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.theAppsOwnCoverHadItsTime() }");
    expect(written).toMatch(/if timeForTheAppsOwnCover == \.invalid \{\n\s+timeForTheAppsOwnCover = application\.beginBackgroundTask/);
    expect(written).toMatch(/func theAppsOwnCoverHadItsTime\(\) \{\n\s+if timeForTheAppsOwnCover != \.invalid \{ UIApplication\.shared\.endBackgroundTask\(timeForTheAppsOwnCover\) \}\n\s+timeForTheAppsOwnCover = \.invalid\n/);
  });
  it("asks Android 13 and later to keep no picture, and makes the window one that cannot be photographed before that", () => {
    const written = plugin.forAndroid(MAIN_ACTIVITY);
    expect(written).toMatch(/super\.onCreate\(null\)\n[^\n]*\n\s+if \(Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.TIRAMISU\) \{\n\s+setRecentsScreenshotEnabled\(false\)\n\s+\} else \{\n\s+window\.addFlags\(android\.view\.WindowManager\.LayoutParams\.FLAG_SECURE\)\n\s+\}/);
  });
  it("writes it once, however often it runs", () => {
    expect(plugin.forTheIphone(plugin.forTheIphone(APP_DELEGATE))).toBe(plugin.forTheIphone(APP_DELEGATE));
    expect(plugin.forAndroid(plugin.forAndroid(MAIN_ACTIVITY))).toBe(plugin.forAndroid(MAIN_ACTIVITY));
  });
  it("stops the build when the start-up code no longer reads as it did", () => {
    expect(() => plugin.forTheIphone(APP_DELEGATE.replace("  // Linking API\n", ""))).toThrow(/looked at again/);
    expect(() => plugin.forTheIphone(APP_DELEGATE.replace("// Linking API", "// Linking API\n  public override func applicationDidEnterBackground(_ application: UIApplication) {}\n  // other"))).toThrow(/looked at again/);
    expect(() => plugin.forAndroid(MAIN_ACTIVITY.replace("super.onCreate(null)", "super.onCreate(savedInstanceState)"))).toThrow(/looked at again/);
    expect(() => plugin.forAndroid(MAIN_ACTIVITY.replace("import android.os.Build\n", ""))).toThrow(/looked at again/);
  });
});
