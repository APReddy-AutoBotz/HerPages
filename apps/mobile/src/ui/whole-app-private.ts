/**
 * Whether the whole app is a window that cannot be photographed. Android 12 and older can keep an app out of the
 * phone's list of open apps in that one way only, so there the app's own start turns it on
 * (plugins/nothing-of-hers-in-the-list-of-open-apps.js), and nothing in the app may turn it off again. A phone that
 * does not say which Android it has is taken for an old one.
 */
export function wholeAppIsPrivate(os: string, version: string | number | undefined): boolean {
  return os === "android" && !(Number(version) >= 33);
}
