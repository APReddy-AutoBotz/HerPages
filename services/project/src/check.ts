import { randomBytes, randomUUID, createHash } from "node:crypto";
import { supabaseVerifier } from "@herpages/api/auth";
import { parseFieldKeys, readConfig, storageSettings } from "@herpages/api/config";
import { s3Store } from "@herpages/api/object-store";
import { connection, ServiceDatabase } from "@herpages/service-db";
import pg from "pg";
import { appliedMigrations, changedSince, migrations, openAsOwner } from "./database.js";
import { BUCKET, FOLDER, othersWhoCanRead, ownerSettings, PleaseFix, readValues, type OwnerSettings } from "./settings.js";
import { LARGEST_FILE, supabase } from "./supabase.js";

export type State = "ok" | "look" | "problem";
export interface Finding { state: State; about: string; words: string }

/** Tries what HerPages will need, on the real project, and tidies up after itself. Changes nothing that stays. */
export async function check(folder = FOLDER, owner: OwnerSettings = ownerSettings(folder), files = migrations()): Promise<Finding[]> {
  const found: Finding[] = [];
  const note = (state: State, about: string, words: string) => void found.push({ state, about, words });
  /** One broken part must not hide what the others would say. */
  async function part(about: string, work: () => Promise<void>) {
    try {
      await work();
    } catch (error) {
      note("problem", about, error instanceof PleaseFix ? error.message : `This could not be checked: ${(error as Error).message}`);
    }
  }
  const project = supabase(owner);
  const api = readValues("api.env", folder);
  const worker = readValues("worker.env", folder);

  await part("Settings", async () => {
    if (!api.DATABASE_URL || !worker.WORKER_DATABASE_URL) throw new PleaseFix("The settings files are missing. Run \"pnpm project:setup\" first.");
    const config = readConfig(api);
    parseFieldKeys(config.FIELD_KEYS ?? "");
    storageSettings(config);
    if (Object.values(api).includes(owner.secretKey)) throw new PleaseFix("The API's settings hold the project's secret key. Take it out: only the worker may have it.");
    if (api.SUPABASE_URL !== owner.supabaseUrl) throw new PleaseFix("The settings files belong to another project. Run \"pnpm project:setup\" again.");
    note("ok", "Settings", "Complete, and the API does not hold the secret key.");
  });

  await part("Keys on this computer", async () => {
    const others = othersWhoCanRead(folder);
    if (others === undefined) note("look", "Keys on this computer", `I cannot tell who else on this computer can read ${folder}. Keep it on a drive that can limit a folder to one account, or be sure that nobody else uses this computer.`);
    else if (others.length > 0) note("look", "Keys on this computer", `Other accounts on this computer can read ${folder}, and I could not close it: ${others.join(", ")}. Close it by hand, or be sure that nobody else uses this computer.`);
    else note("ok", "Keys on this computer", "Only your own account can read the folder with the keys.");
  });

  await part("Database", async () => {
    const client = await openAsOwner(owner);
    try {
      const applied = await appliedMigrations(client);
      const missing = files.filter((file) => !applied.has(file.version));
      const changed = changedSince(files, applied);
      if (missing.length > 0) note("problem", "Database", `${missing.length} steps are missing. Run "pnpm project:setup".`);
      else if (changed.length > 0) note("problem", "Database", `Changed after they were applied: ${changed.join(", ")}.`);
      else note("ok", "Database", `All ${files.length} steps are there and unchanged.`);
      if (applied.size === 0) return;

      const { rows: open } = await client.query("select relname from pg_class where relnamespace = to_regnamespace('hp') and relkind = 'r' and not relrowsecurity");
      if (open.length > 0) note("problem", "Row security", `Off for ${open.map((row) => row.relname).join(", ")}. Nobody may use this project until it is back on.`);
      else note("ok", "Row security", "On for every table.");

      // Supabase's own public roles have no business in our tables.
      const { rows: reach } = await client.query(`select rolname from pg_roles where rolname in ('anon', 'authenticated')
        and has_schema_privilege(rolname, 'hp', 'usage')`);
      if (reach.length > 0) note("problem", "Public roles", `${reach.map((row) => row.rolname).join(" and ")} can reach the HerPages tables.`);

      const { rows: [trial] } = await client.query("select exists (select 1 from hp.notices where reviewed_by = 'nobody: made-up people only') as notices");
      if (trial.notices && !owner.madeUpOnly) note("problem", "Trial", "This project was used for trying things out with made-up people. Use a new project for real ones.");
      else if (owner.madeUpOnly) note("look", "Trial", "This project is marked for made-up people only.");
    } finally {
      await client.end();
    }
  });

  /** A login must be able to do its own part and nothing of the others'. */
  async function login(about: string, url: string | undefined, may: string[], mayNot: string[]) {
    if (!url) return;
    const db = new ServiceDatabase({ connectionString: url, maxConnections: 1, ...(owner.ca ? { ca: owner.ca } : {}) });
    const client = new pg.Client(connection(url, owner.ca));
    client.on("error", () => undefined);
    try {
      await client.connect().catch((error: Error) => { throw new PleaseFix(`It cannot sign in (${error.message}). Run "pnpm project:setup" again.`); });
      const can = async (sql: string) => {
        await client.query("begin");
        const worked = await client.query(sql).then(() => true, () => false);
        await client.query("rollback");
        return worked;
      };
      for (const role of may) if (!(await can(`set local role ${role}`))) throw new PleaseFix(`It cannot act as ${role}.`);
      for (const role of mayNot) if (await can(`set local role ${role}`)) throw new PleaseFix(`It can act as ${role}, which it must never do.`);
      if (await can("select 1 from hp.principals limit 1")) throw new PleaseFix("It can read people's records without choosing a role.");
      note("ok", about, `Signs in, can do its own part and cannot act as ${mayNot.join(", ")}.`);
    } finally {
      await client.end().catch(() => undefined);
      await db.close();
    }
  }
  await part("API login", () => login("API login", api.DATABASE_URL, ["hp_public", "hp_user"], ["hp_worker", "hp_operator", "hp_assurance", "hp_billing"]));
  await part("Worker login", () => login("Worker login", worker.WORKER_DATABASE_URL, ["hp_worker"], ["hp_user", "hp_operator", "hp_assurance", "hp_billing"]));

  await part("Tables from outside", async () => {
    const { ok, status } = await project.tables();
    if (ok) throw new PleaseFix("Anybody with the app can ask the project for HerPages tables. Take \"hp\" out of the exposed schemas (Project Settings, Data API).");
    if (status >= 500) throw new PleaseFix(`The Data API answered ${status}, so this is not known. Try again.`);
    note("ok", "Tables from outside", "The project's public address does not serve them.");
  });

  await part("Signing in", async () => {
    const settings = await project.settings();
    if (settings.status === 401) throw new PleaseFix("The project did not accept SUPABASE_PUBLISHABLE_KEY.");
    const { external, disable_signup } = (settings.value ?? {}) as { external?: { email?: boolean; anonymous_users?: boolean }; disable_signup?: boolean };
    if (!external?.email) throw new PleaseFix("Signing in by email is off. Turn it on under Authentication, Sign In / Providers, Email.");
    if (external.anonymous_users) note("problem", "Signing in", "Anonymous sign-ins are on. HerPages refuses them; turn them off.");
    if (disable_signup) note("look", "Signing in", "New people cannot sign up. Only sign-ins made with \"pnpm project:person\" work.");

    const keys = ((await project.signingKeys()).value as { keys?: { alg?: string; kty?: string }[] } | null)?.keys ?? [];
    if (keys.length === 0) {
      throw new PleaseFix("The project still signs with a shared secret, which the API refuses. Under Project Settings, JWT Keys, choose \"Migrate JWT secret\" and then \"Rotate keys\".");
    }
    // Reserved for examples, so it can never be anybody's address.
    const email = `herpages-check-${randomUUID()}@example.com`;
    const { id, code } = await project.signIn(email);
    try {
      const { ok, status, value } = await project.enterCode(email, code);
      const token = (value as { access_token?: string } | null)?.access_token;
      if (!ok || !token) throw new PleaseFix(`A code from the project was not accepted (it answered ${status}).`);
      const { alg } = JSON.parse(Buffer.from(token.split(".")[0]!, "base64url").toString()) as { alg: string };
      if (alg === "HS256") throw new PleaseFix("New sign-ins still use the shared secret. Under Project Settings, JWT Keys, choose \"Rotate keys\".");
      const person = await supabaseVerifier(owner.supabaseUrl)(token).catch(() => { throw new PleaseFix("The API would refuse the project's sign-ins."); });
      if (person.authUserId !== id) throw new PleaseFix("The sign-in is for somebody else than asked.");
      if (Date.now() - person.signedInAt.getTime() > 600_000) throw new PleaseFix("The sign-in does not say when it happened, which deleting an account needs.");
      note("ok", "Signing in", `A made-up person signed in with a code and the API accepts it (${alg}).`);
    } finally {
      const { ok } = await project.removeSignIn(id);
      if (!ok) note("look", "Signing in", `The made-up sign-in ${email} could not be deleted. Delete it under Authentication, Users.`);
    }
  });

  await part("Encrypted copies", async () => {
    const bucket = await project.bucket();
    if (!bucket) throw new PleaseFix("The private storage is missing. Run \"pnpm project:setup\".");
    if (bucket.public) throw new PleaseFix("The storage is public. Run \"pnpm project:setup\", which makes it private.");
    if (bucket.file_size_limit !== LARGEST_FILE) note("look", "Encrypted copies", "The storage has another size limit than 10 MB. \"pnpm project:setup\" corrects it.");
    const store = s3Store({ ...owner.storage, bucket: BUCKET });
    const bytes = randomBytes(2048);
    const key = `check/${randomUUID()}`;
    try {
      const put = await fetch(await store.uploadUrl(key, bytes.length), { method: "PUT", body: bytes });
      if (!put.ok) throw new PleaseFix(`Storage refused a file (it answered ${put.status}). Are the two STORAGE_ keys and the region right?`);
      const kept = await store.inspect(key, LARGEST_FILE);
      if (kept?.sha256 !== createHash("sha256").update(bytes).digest("hex")) throw new PleaseFix("Storage gave back something else than was stored.");
      const back = await fetch(await store.downloadUrl(key));
      if (!Buffer.from(await back.arrayBuffer()).equals(bytes)) throw new PleaseFix("The link for reading a copy does not work.");
      const paths = [`/storage/v1/object/public/${BUCKET}/${key}`, `/storage/v1/object/${BUCKET}/${key}`];
      for (const path of paths) if ((await project.withoutAnyKey(path)).ok) throw new PleaseFix("The stored file can be read by anybody.");
    } finally {
      await store.remove(key).catch(() => undefined);
    }
    if (await store.inspect(key, LARGEST_FILE)) throw new PleaseFix("A deleted file is still there.");
    note("ok", "Encrypted copies", "A file was stored, read, refused to strangers and deleted.");
  });

  note("look", "Email", "This cannot be checked from here: put the words of supabase/email-template.html into both \"Magic link or OTP\" and \"Confirm sign up\" (Authentication, Emails), so that people get a code and not a link. On Supabase's Free plan that works only after your own email service is connected (SMTP Settings, on the same page).");
  if (!owner.madeUpOnly) note("look", "Email", "Before anybody else than your own team signs in, connect your own email service (Authentication, Emails, SMTP). Supabase's own sends only to your team and only a few an hour.");
  return found;
}
