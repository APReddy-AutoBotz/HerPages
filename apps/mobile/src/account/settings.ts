import type { ServiceSettings } from "@herpages/vault-backup";

/**
 * Where the HerPages service is. Built into the app, and empty until there is one: then
 * nothing about accounts or backup is shown and the app makes no connection at all.
 * Whether backup may be used is still the service's decision.
 */
function read(): ServiceSettings | null {
  const apiUrl = process.env.EXPO_PUBLIC_HERPAGES_API;
  const signInUrl = process.env.EXPO_PUBLIC_SIGN_IN_URL;
  const publishableKey = process.env.EXPO_PUBLIC_SIGN_IN_KEY;
  if (!apiUrl || !signInUrl || !publishableKey) return null;
  // Tokens may never cross a network readable. Only a stand-in on this computer is excused.
  const safe = (url: string) => /^https:\/\//.test(url) || /^http:\/\/(127\.0\.0\.1|10\.0\.2\.2):/.test(url);
  if (!safe(apiUrl) || !safe(signInUrl)) throw new Error("The service addresses must start with https://");
  return { apiUrl, signInUrl, publishableKey };
}

export const serviceSettings = read();

/** Accounts are for adults. A sample never gets one, and neither does somebody who said she is younger. */
export const canHaveAccount = (sample: boolean, age: number | null) => serviceSettings !== null && !sample && (age === null || age >= 18);
