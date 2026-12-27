const { withAppDelegate } = require("expo/config-plugins");

/**
 * An iPhone keeps a copy of what an app fetches in a readable file of the app's own
 * (Library/Caches/<app>/Cache.db), unless the answer forbids it. The answer of a sign-in
 * service holds her sign-in, and the app must not rely on a service to forbid it. So the
 * app keeps nothing it fetches: what has to last is in her encrypted notebook or the keychain.
 */
const FIRST = "    let delegate = ReactNativeDelegate()";
const NOTHING = [
  "    // Nothing the app fetches is kept in a file. See plugins/nothing-kept-from-the-network.js.",
  "    URLCache.shared = URLCache(memoryCapacity: 0, diskCapacity: 0, directory: nil)",
].join("\n");

module.exports = (config) =>
  withAppDelegate(config, (mod) => {
    const { language, contents } = mod.modResults;
    if (language !== "swift" || !contents.includes(FIRST)) {
      // Better no app than one that quietly keeps her sign-in in a readable file.
      throw new Error("nothing-kept-from-the-network: the iPhone app starts differently now, so the plugin must be looked at again");
    }
    if (!contents.includes(NOTHING)) mod.modResults.contents = contents.replace(FIRST, `${NOTHING}\n${FIRST}`);
    return mod;
  });
