import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { buildApp } from "@herpages/api/app";
import { supabaseVerifier } from "@herpages/api/auth";
import { parseFieldKeys, readConfig, storageSettings } from "@herpages/api/config";
import { s3Store } from "@herpages/api/object-store";
import { ServiceDatabase } from "@herpages/service-db";
import contract from "../../../contracts/feature-flags.json" with { type: "json" };
import { asRole, openAsOwner } from "./database.js";
import { goBetween, SIGN_IN_PORT, throughGoBetween } from "./go-between.js";
import { FOLDER, ownerSettings, PleaseFix, readValues, ROOT, type OwnerSettings } from "./settings.js";

const API = 3001;
const WEB = 3000;

/** The words the phone app shows, recorded as a trial version that nobody has reviewed. */
async function publishTrialNotices(owner: OwnerSettings) {
  // The app is not an ES module package, so Node may put its words one level down.
  type Words = typeof import("../../../apps/mobile/src/copy/notices.js");
  const loaded = (await import("../../../apps/mobile/src/copy/notices.js")) as Words & { default?: Words };
  const agreements = loaded.agreements ?? loaded.default!.agreements;
  const client = await openAsOwner(owner);
  try {
    for (const [purpose, words] of Object.entries(agreements)) {
      const fingerprint = createHash("sha256").update(words.join("\n")).digest("hex");
      await client.query("begin");
      await client.query("update hp.notices set is_current = false where purpose = $1 and text_sha256 <> $2", [purpose, fingerprint]);
      await client.query(`insert into hp.notices (purpose, version, text_sha256, is_current, reviewed_by)
        values ($1, 'trial-' || left($2, 8), $2, true, 'nobody: made-up people only') on conflict (purpose, version) do update set is_current = true`, [purpose, fingerprint]);
      await client.query("commit");
    }
    const { rows: [cover] } = await client.query("select exists (select 1 from hp.moderation_cover where ends_at > now() + interval '1 day') as there");
    if (!cover.there) await asRole(client, "hp_operator", "select hp.set_moderation_cover(now(), now() + interval '30 days')");
  } finally {
    await client.end();
  }
}

/**
 * Runs the API, the worker and the website on this computer against the project, with every part
 * that may be built switched on. Those parts still wait for expert reviews, so it only does this
 * for a project marked for made-up people, and it listens on this computer alone. The API that
 * gets hosted (services/api/src/main.ts) has no way to do the same.
 */
export async function tryOut(say: (line: string) => void, folder = FOLDER, owner: OwnerSettings = ownerSettings(folder), { api: port = API, web = WEB, signIn = SIGN_IN_PORT } = {}) {
  if (!owner.madeUpOnly) {
    throw new PleaseFix("This switches on parts that wait for expert reviews, so it needs a project of its own. If this project will only ever hold made-up people, write MADE_UP_PEOPLE_ONLY='yes' in owner.env.");
  }
  const settings = readValues("api.env", folder);
  if (!settings.DATABASE_URL) throw new PleaseFix("Run \"pnpm project:setup\" first.");
  const config = readConfig(settings);
  await publishTrialNotices(owner);

  const db = new ServiceDatabase({ connectionString: config.DATABASE_URL!, maxConnections: 5, ...(config.DATABASE_CA ? { ca: config.DATABASE_CA } : {}) });
  const app = buildApp({
    db, verifyToken: supabaseVerifier(owner.supabaseUrl), fields: parseFieldKeys(config.FIELD_KEYS!), objects: s3Store(storageSettings(config)!),
    websiteKey: config.WEBSITE_KEY!,
    // On for everything that has a review gate. What HerPages will never do has none and stays off.
    flags: Object.fromEntries(Object.entries(contract.flags).map(([name, flag]) => [name, { ...flag, enabled: flag.gate.startsWith("G") }])),
  }, { logTo: false });
  await app.listen({ port, host: "127.0.0.1" });
  const between = await goBetween(say, owner, signIn);

  const running: ChildProcess[] = [];
  const start = (name: string, args: string[], cwd: string, values: Record<string, string>) => {
    const child = spawn(process.execPath, args, { cwd, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, ...values } });
    child.once("exit", (code) => { if (code) say(`The ${name} stopped (${code}).`); });
    running.push(child);
  };
  const worker = join(ROOT, "services/worker");
  start("background worker", ["--import", "tsx", "src/main.ts"], worker, readValues("worker.env", folder));
  const website = join(ROOT, "apps/web");
  const built = existsSync(join(website, ".next/BUILD_ID"));
  if (built) {
    start("website", ["node_modules/next/dist/bin/next", "start", "-p", String(web), "-H", "127.0.0.1"], website,
      { ...readValues("web.env", folder), API_URL: `http://127.0.0.1:${port}`, SUPABASE_URL: throughGoBetween(signIn), WEB_LOCAL_HTTP: "1" });
    say(`Website: http://127.0.0.1:${web}`);
  } else {
    say("Website: not built yet. Run \"pnpm --filter @herpages/web build\" once and start this again.");
  }
  say(`API: http://127.0.0.1:${port}`);
  say("Signing in: type any address ending in @example.com. No email is sent; the code appears in this window.");
  say("Everything that waits for a review is switched on here. Use made-up people only. Stop with Ctrl+C.");
  return {
    async stop() {
      for (const child of running) child.kill();
      await between.stop();
      await app.close();
      await db.close();
    },
  };
}
