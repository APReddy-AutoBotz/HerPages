import { randomBytes } from "node:crypto";
import { allowOwner, loginUrl, migrate, newPassword, openAsOwner, setLoginPassword } from "./database.js";
import { BUCKET, FOLDER, oneLine, ownerSettings, readValues, writeValues, type OwnerSettings, type Values } from "./settings.js";
import { supabase } from "./supabase.js";

/**
 * Brings an empty Supabase project to where HerPages can run on it. Everything it does can be
 * repeated: passwords and keys that were made before are kept, and steps already done are skipped.
 */
export async function setUp(say: (line: string) => void, folder = FOLDER, owner: OwnerSettings = ownerSettings(folder)) {
  const client = await openAsOwner(owner);
  const kept = { api: readValues("api.env", folder), worker: readValues("worker.env", folder) };
  const passwordIn = (url: string | undefined) => (url ? new URL(url).password : "") || newPassword();
  const api = passwordIn(kept.api.DATABASE_URL);
  const worker = passwordIn(kept.worker.WORKER_DATABASE_URL);
  try {
    const added = await migrate(client);
    say(added.length > 0 ? `Database: ${added.length} steps applied.` : "Database: already up to date.");
    await setLoginPassword(client, "hp_api_login", api);
    await setLoginPassword(client, "hp_worker_login", worker);
    await allowOwner(client, "hp_operator");
    say("Database: the two narrow logins have passwords that only the settings files know.");
  } finally {
    await client.end();
  }
  say({ made: "Storage: the private place for encrypted copies was made.", corrected: "Storage: the private place was corrected.", unchanged: "Storage: already right." }[await supabase(owner).keepBucket()]);

  const ca: Values = owner.ca ? { DATABASE_CA: oneLine(owner.ca) } : {};
  const storage: Values = {
    STORAGE_ENDPOINT: owner.storage.endpoint, STORAGE_BUCKET: BUCKET, STORAGE_REGION: owner.storage.region,
    STORAGE_ACCESS_KEY_ID: owner.storage.accessKeyId, STORAGE_SECRET_ACCESS_KEY: owner.storage.secretAccessKey,
  };
  const WEBSITE_KEY = kept.api.WEBSITE_KEY || randomBytes(32).toString("hex");
  const SUPABASE_URL = owner.supabaseUrl;
  writeValues("api.env", "For the API only", {
    SUPABASE_URL, DATABASE_URL: loginUrl(owner.ownerUrl, "hp_api_login", api), ...ca,
    // Losing this makes applicants' answers unreadable, so a second run must never replace it.
    FIELD_KEYS: kept.api.FIELD_KEYS || `1:${randomBytes(32).toString("base64")}`,
    WEBSITE_KEY, ...storage,
    // Kept if the owner added them for the place it is hosted.
    ...Object.fromEntries(["API_PORT", "API_HOST", "TRUSTED_PROXIES"].flatMap((name) => (kept.api[name] ? [[name, kept.api[name]]] : []))),
  }, folder);
  writeValues("worker.env", "For the background worker only. The API must never be given these", {
    SUPABASE_URL, WORKER_DATABASE_URL: loginUrl(owner.ownerUrl, "hp_worker_login", worker), ...ca,
    SUPABASE_SERVICE_ROLE_KEY: owner.secretKey, ...storage,
  }, folder);
  writeValues("web.env", "For the website only. Set API_URL to the API's public https address when hosting", {
    API_URL: readValues("web.env", folder).API_URL || "http://127.0.0.1:3001",
    SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: owner.publishableKey, WEBSITE_KEY,
  }, folder);
  writeValues("phone.env", "For building the phone app. These three are public: they are inside the app", {
    EXPO_PUBLIC_HERPAGES_API: readValues("phone.env", folder).EXPO_PUBLIC_HERPAGES_API || "http://127.0.0.1:3001",
    EXPO_PUBLIC_SIGN_IN_URL: `${SUPABASE_URL}/auth/v1`, EXPO_PUBLIC_SIGN_IN_KEY: owner.publishableKey,
  }, folder);
  say(`Settings: four files written to ${folder}. FIELD_KEYS in api.env is the only key to applicants' answers: keep a copy in a password manager.`);
}
