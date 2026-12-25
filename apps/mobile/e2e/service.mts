/**
 * What the connected version of the app talks to in tests, all on this computer: the real API
 * on a throwaway PostgreSQL, with stand-ins for the sign-in service and the file storage.
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { buildApp } from "@herpages/api/app";
import { supabaseVerifier } from "@herpages/api/auth";
import { FieldCrypto } from "@herpages/api/field-crypto";
import { NOTICE, publishNotices, startLocalPostgres } from "@herpages/service-db/testing";
import contract from "../../../contracts/feature-flags.json" with { type: "json" };
import { startFileStore } from "../../../services/api/src/__tests__/file-store.js";
import { startSignInStandIn } from "../../web/e2e/sign-in-stand-in.js";

// The app is not an ES module package, so its words are loaded the older way.
const { en } = createRequire(import.meta.url)("../src/copy/en.ts") as typeof import("../src/copy/en.js");

const [API, SIGN_IN, HELPER] = [4191, 4192, 4193];
const codes = new Map<string, string>();
const db = await startLocalPostgres();
await publishNotices(db);
// The fingerprint of the words the app really shows.
await db.admin.query("update hp.notices set text_sha256 = $1 where purpose = 'encrypted_backup' and version = $2",
  [createHash("sha256").update(en.account.notice.join("\n")).digest("hex"), NOTICE]);
const files = await startFileStore();
const signIn = await startSignInStandIn(SIGN_IN, (email, code) => void codes.set(email, code));
const flags = Object.fromEntries(Object.entries(contract.flags).map(([name, flag]) => [name, { ...flag, enabled: ["real_personal_vault", "cloud_vault_backup"].includes(name) }]));
const app = buildApp({
  db: db.api, flags, objects: files.store, verifyToken: supabaseVerifier(signIn.url), fields: new FieldCrypto(new Map([[1, Buffer.alloc(32, 9)]])),
}, { logTo: false });
await app.listen({ port: API, host: "127.0.0.1" });

// What a test cannot do in the app: read the email, pass an age check, wait for the nightly erasing.
const helper = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://x");
  const email = url.searchParams.get("email") ?? "";
  try {
    if (url.pathname === "/code") return void response.end(codes.get(email) ?? "");
    if (url.pathname === "/adult") {
      const { rows: [subject] } = await db.admin.query(
        "select s.id from hp.policy_subjects s join hp.principals p on p.id = s.principal_id where p.auth_user_id = $1", [signIn.userFor(email).id]);
      await db.privileged.asAssuranceAdapter((q) => q.rows("select hp.record_age_assurance($1, 'adult', $2)", [subject.id, `synthetic-${subject.id}`]));
      return void response.end();
    }
    if (url.pathname === "/stored") return void response.end(Buffer.concat([...files.files.values()]));
    if (url.pathname === "/erase") {
      const { rows } = await db.admin.query("select request_id from hp.deletion_jobs");
      for (const { request_id } of rows) await db.worker.asWorker((q) => q.rows("select hp.process_deletion($1)", [request_id]));
      return void response.end();
    }
    response.writeHead(404).end();
  } catch (error) {
    response.writeHead(500).end(String(error));
  }
});
await new Promise<void>((ready) => helper.listen(HELPER, "127.0.0.1", ready));

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  helper.close();
  await app.close();
  await signIn.stop();
  await files.stop();
  await db.stop();
  process.exit(0);
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void stop());
