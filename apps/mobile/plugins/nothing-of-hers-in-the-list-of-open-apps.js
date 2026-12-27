/**
 * A phone keeps a picture of every open app for its list of open apps, and whoever holds the phone can turn to that
 * list without opening the app. That picture must show nothing of hers, also while her Pages are locked (threat
 * TH-03, "preview masking").
 *
 * iPhone: the phone takes its picture as the app's `applicationDidEnterBackground` returns, and no animation gets to
 * finish before it (Apple's QA1838). So the app lays the picture it starts with over each of its windows there,
 * without animation, and takes it off when the app is in front again. From that moment on the screen is the app's
 * own business again: what it lays over her screens until it knows whether her notebook has to close is drawn a
 * moment after the app has left the screen (`src/ui/cover.tsx`), so the iPhone is asked to let the app run for two
 * seconds more instead of stopping it at once.
 *
 * Android 13 and later: the app asks the phone to keep no picture of it. Screenshots still work. Android 12 and
 * older know one way only, a window that cannot be photographed at all, so there the whole app is such a window and
 * a screenshot inside HerPages does not work. `src/ui/whole-app-private.ts` keeps the app from ending that again.
 *
 * Better no app than one that quietly shows her Page in that list: when the app's own start-up code no longer reads
 * as it did, the build stops here.
 */
const SEE = "See plugins/nothing-of-hers-in-the-list-of-open-apps.js.";

const IPHONE_BEFORE = "  // Linking API\n";
const IPHONE = `  // The picture the iPhone keeps of the app for its list of open apps shows nothing of hers. ${SEE}
  private var coversOfHerPages: [UIView] = []
  private var whereTheCoversComeFrom: [UIViewController] = []
  private var timeForTheAppsOwnCover = UIBackgroundTaskIdentifier.invalid

  private func theAppsOwnCoverHadItsTime() {
    if timeForTheAppsOwnCover != .invalid { UIApplication.shared.endBackgroundTask(timeForTheAppsOwnCover) }
    timeForTheAppsOwnCover = .invalid
  }

  public override func applicationDidEnterBackground(_ application: UIApplication) {
    if coversOfHerPages.isEmpty {
      var windows = application.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }.filter { !$0.isHidden }
      if windows.isEmpty, let window = window { windows = [window] }
      for window in windows {
        // The picture the app starts with, and no animation: the iPhone takes its own picture as this method returns.
        var cover = UIView()
        if let name = Bundle.main.object(forInfoDictionaryKey: "UILaunchStoryboardName") as? String,
          Bundle.main.path(forResource: name, ofType: "storyboardc") != nil,
          let first = UIStoryboard(name: name, bundle: nil).instantiateInitialViewController() {
          whereTheCoversComeFrom.append(first)
          cover = first.view
        }
        // Nothing may show through it.
        if (cover.backgroundColor?.cgColor.alpha ?? 0) < 1 { cover.backgroundColor = .systemBackground }
        cover.frame = window.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        window.addSubview(cover)
        coversOfHerPages.append(cover)
      }
    }
    // The app's own cover over her screens is drawn a moment after this. Until then the iPhone must not stop the app.
    if timeForTheAppsOwnCover == .invalid {
      timeForTheAppsOwnCover = application.beginBackgroundTask(expirationHandler: { [weak self] in self?.theAppsOwnCoverHadItsTime() })
      DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in self?.theAppsOwnCoverHadItsTime() }
    }
    super.applicationDidEnterBackground(application)
  }

  public override func applicationDidBecomeActive(_ application: UIApplication) {
    coversOfHerPages.forEach { $0.removeFromSuperview() }
    coversOfHerPages = []
    whereTheCoversComeFrom = []
    super.applicationDidBecomeActive(application)
  }

`;

const ANDROID_AFTER = "    super.onCreate(null)\n";
const ANDROID = `    // The list of open apps shows no picture of what she had on the screen. ${SEE}
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      setRecentsScreenshotEnabled(false)
    } else {
      window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
    }
`;

const once = (contents, mark) => contents.split(mark).length === 2;
const ALREADY =
  "already does this in other words. If an older version of this plugin wrote them, make the folder anew with `npx expo prebuild --clean`; if not, the plugin must be looked at again";

/** The iPhone app's AppDelegate.swift with the cover in it. */
function forTheIphone(contents) {
  if (contents.includes(IPHONE)) return contents;
  if (/func applicationDidEnterBackground|func applicationDidBecomeActive/.test(contents)) throw new Error(`nothing-of-hers-in-the-list-of-open-apps: the iPhone app ${ALREADY}`);
  if (!once(contents, IPHONE_BEFORE) || !contents.includes("class AppDelegate: ExpoAppDelegate")) {
    throw new Error("nothing-of-hers-in-the-list-of-open-apps: the iPhone app starts differently now, so the plugin must be looked at again");
  }
  return contents.replace(IPHONE_BEFORE, `${IPHONE}${IPHONE_BEFORE}`);
}

/** The Android app's MainActivity.kt with the request to the phone in it. */
function forAndroid(contents) {
  if (contents.includes(ANDROID)) return contents;
  if (/setRecentsScreenshotEnabled|FLAG_SECURE/.test(contents)) throw new Error(`nothing-of-hers-in-the-list-of-open-apps: the Android app ${ALREADY}`);
  if (!once(contents, ANDROID_AFTER) || !contents.includes("import android.os.Build\n")) {
    throw new Error("nothing-of-hers-in-the-list-of-open-apps: the Android app starts differently now, so the plugin must be looked at again");
  }
  return contents.replace(ANDROID_AFTER, `${ANDROID_AFTER}${ANDROID}`);
}

module.exports = function nothingOfHersInTheListOfOpenApps(config) {
  const { withAppDelegate, withMainActivity } = require("expo/config-plugins");
  config = withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== "swift") throw new Error("nothing-of-hers-in-the-list-of-open-apps: the iPhone app is no longer written in Swift");
    mod.modResults.contents = forTheIphone(mod.modResults.contents);
    return mod;
  });
  return withMainActivity(config, (mod) => {
    if (mod.modResults.language !== "kt") throw new Error("nothing-of-hers-in-the-list-of-open-apps: the Android app is no longer written in Kotlin");
    mod.modResults.contents = forAndroid(mod.modResults.contents);
    return mod;
  });
};
module.exports.forTheIphone = forTheIphone;
module.exports.forAndroid = forAndroid;
