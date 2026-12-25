/**
 * Everything the website needs, on this computer, with invented content: a throwaway
 * PostgreSQL, the real API, a stand-in for the sign-in service and the built website.
 * `pnpm --filter @herpages/web build`, then `pnpm --filter @herpages/web demo`.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { buildApp } from "@herpages/api/app";
import { supabaseVerifier } from "@herpages/api/auth";
import { FieldCrypto } from "@herpages/api/field-crypto";
import { listing, publishNotices, NOTICE, startLocalPostgres } from "@herpages/service-db/testing";
import contract from "../../../contracts/feature-flags.json" with { type: "json" };
import { startSignInStandIn } from "./sign-in-stand-in.js";

const WEB = 4180;
const API = 4181;
const SIGN_IN = 4182;
const TESTS = 4183;

const WEBSITE_KEY = "only-for-this-computer-only-for-this-computer";

const codes = new Map<string, string>();
const db = await startLocalPostgres();
await publishNotices(db);
const signIn = await startSignInStandIn(SIGN_IN, (email, code) => {
  codes.set(email, code);
  console.log(`Sign-in code for ${email}: ${code}`);
}, Number(process.env.TOKEN_SECONDS ?? 3600));

// All switches are on here, and only here. The real API reads the reviewed file.
const flags = Object.fromEntries(Object.entries(contract.flags).map(([name, flag]) => [name, { ...flag, enabled: true }]));
const app = buildApp({
  db: db.api, flags, verifyToken: supabaseVerifier(signIn.url), fields: new FieldCrypto(new Map([[1, Buffer.alloc(32, 9)]])),
  websiteKey: WEBSITE_KEY,
}, { logTo: false });
await app.listen({ port: API, host: "127.0.0.1" });

/** An account that has been through an age check, which no real provider does yet. */
async function person(email: string, roles: string[] = []) {
  const { id: authId } = signIn.userFor(email);
  const { id } = await db.api.asPublic((q) => q.one<{ id: string }>("select hp.open_account($1) as id", [authId]));
  const { subject } = await db.api.asUser(id, (q) => q.one<{ subject: string }>("select hp.own_subject() as subject"));
  await db.privileged.asAssuranceAdapter((q) => q.rows("select hp.record_age_assurance($1, 'adult', $2)", [subject, `synthetic-${id}`]));
  for (const role of roles) await db.privileged.asOperator((q) => q.rows("select hp.grant_staff_role($1, $2, 30)", [id, role]));
  return { id, subject, assurance: `synthetic-${id}` };
}

async function apply(program: string, answers: Record<string, string>) {
  const p = await person(`applicant-${Math.random().toString(36).slice(2)}@example.com`);
  await db.api.asUser(p.id, (q) => q.rows("select hp.record_consent($1, 'program_application', $2, $3, $4)", [p.subject, NOTICE, p.assurance, program]));
  const fields = new FieldCrypto(new Map([[1, Buffer.alloc(32, 9)]]));
  const sealed = Object.fromEntries(Object.entries(answers).map(([name, value]) =>
    [name, fields.seal(value, ["application", program, p.subject, name]).toString("base64")]));
  return db.api.asUser(p.id, (q) => q.one<{ id: string }>("select hp.submit_application($1, $2, $3) as id", [program, p.subject, sealed]));
}

const editor = await person("editor@example.com", ["editor"]);
await person("second-editor@example.com", ["editor", "org_verifier"]);
const samples = [
  { title: "Made-up night-sky course", organizer: "Fictional Observatory", category: "learning", eligibility: { min_age: 13, max_age: null, description: "Anyone curious. No telescope needed." } },
  { title: "Made-up grant for a second start", organizer: "Fictional Workers' Trust", category: "scholarship", cost_status: "unknown", deadline: null, eligibility: { min_age: 35, max_age: null, description: "Women returning to paid work. The rules do not say how long the break has to be." } },
  { title: "Made-up lake clean-up", organizer: "Fictional Lake Friends", category: "volunteering", mode: "onsite", eligibility: { min_age: 16, max_age: null, description: "Able to walk for two hours. Bring water." } },
];
const second = (await db.admin.query("select principal_id as id from hp.staff_roles where role = 'org_verifier'")).rows[0].id as string;
for (const sample of samples) {
  const { id } = await db.api.asUser(editor.id, (q) => q.one<{ id: string }>("select id from hp.save_opportunity(null, null, null, $1)", [listing(sample)]));
  await db.api.asUser(editor.id, (q) => q.rows("select hp.submit_opportunity($1, 1)", [id]));
  await db.api.asUser(second, (q) => q.rows("select hp.decide_opportunity($1, 1, 'published', 'Invented for the demo')", [id]));
}

// What a test cannot do through the website: read the email, pass an age check, apply from a phone.
const helper = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://x");
  const email = url.searchParams.get("email") ?? "";
  if (url.pathname === "/code") return void response.end(codes.get(email) ?? "");
  if (url.pathname === "/person") return void response.end((await person(email, url.searchParams.getAll("role"))).id);
  if (url.pathname === "/apply") {
    return void response.end((await apply(url.searchParams.get("program")!, { display_name: "Example Person", statement: "I built a made-up weather station." })).id);
  }
  response.writeHead(404).end();
});
await new Promise<void>((ready) => helper.listen(TESTS, "127.0.0.1", ready));

const web = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(WEB), "-H", "127.0.0.1"], {
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  stdio: "inherit",
  env: { ...process.env, API_URL: `http://127.0.0.1:${API}`, SUPABASE_URL: signIn.url, SUPABASE_PUBLISHABLE_KEY: "local-publishable-key", WEBSITE_KEY, WEB_LOCAL_HTTP: "1" },
});
console.log(`Open http://127.0.0.1:${WEB}. Sign in as editor@example.com or any address; the code is printed here.`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  web.kill();
  helper.close();
  await app.close();
  await signIn.stop();
  await db.stop();
  process.exit(0);
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void stop());
web.once("exit", () => void stop());
