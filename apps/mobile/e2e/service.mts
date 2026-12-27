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
import type { AssistantProvider } from "@herpages/assistance";
import { activity, listing, NOTICE, publishNotices, startLocalPostgres } from "@herpages/service-db/testing";
import contract from "../../../contracts/feature-flags.json" with { type: "json" };
import { startFileStore } from "../../../services/api/src/__tests__/file-store.js";
import { startSignInStandIn } from "../../web/e2e/sign-in-stand-in.js";

// The app is not an ES module package, so its words are loaded the older way.
const { agreements } = createRequire(import.meta.url)("../src/copy/notices.ts") as typeof import("../src/copy/notices.js");

// Known numbers, so that an emulator can be given a way to each of them.
const [API, SIGN_IN, HELPER, FILES] = [4191, 4192, 4193, 4194];
const codes = new Map<string, string>();
const db = await startLocalPostgres();
await publishNotices(db);
// The fingerprints of the words the app really shows.
for (const [purpose, words] of Object.entries(agreements)) {
  await db.admin.query("update hp.notices set text_sha256 = $1 where purpose = $2 and version = $3", [createHash("sha256").update(words.join("\n")).digest("hex"), purpose, NOTICE]);
}
const files = await startFileStore(FILES);
const signIn = await startSignInStandIn(SIGN_IN, (email, code) => void codes.set(email, code));
const flags = Object.fromEntries(Object.entries(contract.flags).map(([name, flag]) => [name, { ...flag, enabled: flag.gate.startsWith("G") }]));
const fields = new FieldCrypto(new Map([[1, Buffer.alloc(32, 9)]]));
/** What the AI stand-in was sent, so that a test can compare it with what she was shown. */
const sentToAssistant: string[] = [];
let paper = "";
const assistant: AssistantProvider = {
  name: "Stand-in", model: "none", keeps: "Nothing. It is a test on this computer.", micros: { input: 3000, output: 15000 },
  async complete({ disclosed }) {
    sentToAssistant.push(disclosed);
    const source = /<source id="([0-9a-f-]{36})">/.exec(disclosed)?.[1];
    const answer = source
      ? { summary: "This made-up course is open to anyone who is curious.", known: ["It takes place online."], unknown: ["How long each evening lasts."], next_steps: ["Look at the organizer's own page."], source_ids: [source] }
      : { steps: [{ text: "Walk to the pool and look at the times", why: "You want to learn to swim" }, { text: "Ask about a class for beginners", why: "It is a first step in the water" }], activity_ids: [], unknown: ["What a class costs."] };
    return { text: disclosed.includes("break the rules") ? "I have called the police." : JSON.stringify(answer), inputTokens: 500, outputTokens: 100 };
  },
};
const app = buildApp({ db: db.api, flags, objects: files.store, verifyToken: supabaseVerifier(signIn.url), fields, assistant }, { logTo: false });
await app.listen({ port: API, host: "127.0.0.1" });

// ------------------------------------------- the people on the other side, all invented
type Row = Record<string, string>;
const as = (who: string, sql: string, values: unknown[] = []) => db.api.asUser(who, (q) => q.rows<Row>(sql, values));
async function adult(roles: string[] = []) {
  const { id: authId } = signIn.userFor(`other-${Math.random().toString(36).slice(2)}@example.com`);
  const { id } = await db.api.asPublic((q) => q.one<{ id: string }>("select hp.open_account($1) as id", [authId]));
  const [subject] = await as(id, "select hp.own_subject() as id");
  await db.privileged.asAssuranceAdapter((q) => q.rows("select hp.record_age_assurance($1, 'adult', $2)", [subject!.id, `synthetic-${id}`]));
  for (const role of roles) await db.privileged.asOperator((q) => q.rows("select hp.grant_staff_role($1, $2, 30)", [id, role]));
  return { id, subject: subject!.id };
}
const staff = await adult(["org_verifier", "editor"]);
const editor = await adult(["editor"]);
const moderator = await adult(["moderator"]);
await adult(["moderator"]);
await db.privileged.asOperator((q) => q.rows("select hp.set_moderation_cover(now() - interval '1 minute', now() + interval '7 days'), hp.set_assistance_budget(100000000)"));
const owner = await adult();
const org = (await as(owner.id, "select hp.register_organization('Made-up Foundation') as id"))[0]!.id;
await as(staff.id, "select hp.decide_organization($1, 'verified')", [org]);
const course = (await as(editor.id, "select id from hp.save_opportunity(null, null, null, $1)", [listing({
  title: "Made-up night-sky course", organizer: "Fictional Observatory", eligibility: { min_age: null, max_age: null, description: "Anyone curious. No telescope needed." } })]))[0]!.id;
await as(editor.id, "select hp.submit_opportunity($1, 1)", [course]);
await as(staff.id, "select hp.decide_opportunity($1, 1, 'published', 'Invented for a test')", [course]);
// The background worker's part: without it nobody would notice a missed check-in, and none may be started.
const watch = () => db.worker.asWorker((q) => q.rows("select hp.run_safety_work()"));
await watch();
const watching = setInterval(() => void watch().catch(() => undefined), 20_000);

/** What only somebody other than the person at the phone can do. Each returns what the test needs next. */
const others: Record<string, (asked: (name: string) => string) => Promise<unknown>> = {
  async program(asked) {
    const id = (await as(owner.id, "select id from hp.save_program($1, null, $2)", [org, {
      title: asked("title"), min_age: 18, max_age: null, allowed_fields: ["display_name", "contact_email", "statement", "guardian_contact_email"], retention_days: 90 }]))[0]!.id;
    await as(owner.id, "select hp.set_program_state($1, 'open')", [id]);
    return id;
  },
  "close-program": (asked) => as(owner.id, "select hp.set_program_state($1, 'closed')", [asked("id")]),
  async applications(asked) {
    const program = asked("id");
    const { rows } = await db.admin.query("select id, applicant_ref from hp.applications where program_id = $1", [program]);
    return Promise.all(rows.map(async ({ id, applicant_ref }) => {
      const opened = await db.api.asUser(owner.id, (q) => q.rows<{ field_name: string; encrypted_value: Buffer }>("select * from hp.open_application($1)", [id])).catch(() => null);
      return opened && Object.fromEntries(opened.map((f) => [f.field_name, fields.open(f.encrypted_value, ["application", program, applicant_ref, f.field_name])]));
    }));
  },
  /** The organization starts reading. */
  async "read-application"(asked) {
    const { rows } = await db.admin.query("select id from hp.applications where program_id = $1", [asked("id")]);
    for (const { id } of rows) await as(owner.id, "select hp.decide_application($1, 'in_review')", [id]);
  },
  /** What the payment provider's message would do. Nothing was really paid. */
  async seat(asked) {
    const { rows: [payer] } = await db.admin.query("select id from hp.principals where auth_user_id = $1", [signIn.userFor(asked("email")).id]);
    await db.privileged.asBilling((q) => q.rows("select hp.record_payment($1, 'family_seat', 'invoice', $2, now() + interval '30 days')", [payer.id, `made-up-${payer.id}`]));
  },
  /** The outside check of a guardian. The child it is about is made up. */
  async guardian(asked) {
    const { rows: [link] } = await db.admin.query(`select r.id, r.subject_id from hp.relationships r join hp.principals p on p.id = r.actor_id
      where p.auth_user_id = $1 and r.state = 'assurance_pending'`, [signIn.userFor(asked("email")).id]);
    await db.privileged.asAssuranceAdapter(async (q) => {
      await q.rows("select hp.record_age_assurance($1, 'minor', $2)", [link.subject_id, `synthetic-${link.subject_id}`]);
      await q.rows("select hp.verify_guardianship($1, true, $2)", [link.id, `synthetic-${link.id}`]);
    });
    return link.subject_id;
  },
  /** Her 18th birthday, as the service sees it. */
  async birthday(asked) {
    await db.admin.query("update hp.policy_subjects set next_transition_at = now() - interval '1 minute' where id = $1", [asked("child")]);
    await db.worker.asWorker((q) => q.rows("select hp.begin_due_transitions()"));
  },
  /** The outside check found that this account belongs to the person the child's Pages are about. */
  async "is-her"(asked) {
    const { rows: [person] } = await db.admin.query("select id from hp.principals where auth_user_id = $1", [signIn.userFor(asked("email")).id]);
    await db.privileged.asAssuranceAdapter((q) => q.rows("select hp.confirm_independent_adult($1, $2, $3)", [asked("child"), person.id, `synthetic-${person.id}`]));
  },
  assistant: async () => sentToAssistant,
  /** A sheet of paper for a test that cannot carry words from one screen to the next itself. */
  async keep(asked) { paper = asked("words"); },
  kept: async () => paper,
  /** One editor writes an activity and another approves it. */
  async activity(asked) {
    const id = (await as(editor.id, "select id from hp.save_activity(null, null, $1)", [activity({ title: asked("title") })]))[0]!.id;
    await as(editor.id, "select hp.submit_activity($1, 1)", [id]);
    await as(staff.id, "select hp.decide_activity($1, 1, 'published', 'Invented for a test')", [id]);
  },
  async circle(asked) {
    const id = (await as(moderator.id, "select hp.save_circle(null, $1) as id", [{ name: asked("name"), about: "An invented circle for a test.", rules: "Be kind. Keep other people's stories here." }]))[0]!.id;
    await as(moderator.id, "select hp.set_circle_state($1, 'open')", [id]);
    return id;
  },
  /** A moderator takes the case about these words and takes the post down. */
  async moderate(asked) {
    const { rows: [found] } = await db.admin.query("select id from hp.moderation_cases where evidence = $1 and decided_at is null", [asked("words")]);
    await as(moderator.id, "select hp.take_case($1)", [found.id]);
    await as(moderator.id, "select hp.decide_case($1, 'remove_post', 'This was unkind to somebody else here.')", [found.id]);
  },
  async "mentor-program"(asked) {
    const id = (await as(owner.id, "select hp.save_mentor_program($1, null, $2) as id", [org, {
      title: asked("title"), scope: "Talking about returning to paid work.", boundaries: "No money and no meetings at home.", weeks: 8 }]))[0]!.id;
    await as(owner.id, "select hp.set_mentor_program_state($1, 'open')", [id]);
    return id;
  },
  async "accept-mentors"(asked) {
    const { rows } = await db.admin.query("select id from hp.mentors where program_id = $1 and state = 'proposed'", [asked("program")]);
    for (const { id } of rows) await as(owner.id, "select hp.accept_mentor($1, $2)", [id, JSON.stringify([{ what: "references", on: "2026-12-01" }])]);
  },
  /** Moves the clock of her running check-in instead of waiting for it. */
  async late(asked) {
    await db.admin.query(`update hp.safety_sessions s set started_at = started_at - make_interval(mins => $2), check_in_due = check_in_due - make_interval(mins => $2), ends_at = ends_at - make_interval(mins => $2)
      from hp.principals p where p.id = s.owner_id and p.auth_user_id = $1 and s.closed_at is null`, [signIn.userFor(asked("email")).id, Number(asked("minutes"))]);
    // Once to notice, once to tell.
    await watch();
    await watch();
  },
};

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
      // Hers only: tests run side by side, and another one may be waiting for its own to be unfinished.
      const { rows } = await db.admin.query(
        "select j.request_id from hp.deletion_jobs j join hp.principals p on p.id = j.actor_id where p.auth_user_id = $1", [signIn.userFor(email).id]);
      for (const { request_id } of rows) await db.worker.asWorker((q) => q.rows("select hp.process_deletion($1)", [request_id]));
      return void response.end();
    }
    const other = others[url.pathname.slice(1)];
    if (other) {
      const answer = await other((name) => url.searchParams.get(name) ?? "");
      return void response.end(typeof answer === "string" ? answer : JSON.stringify(answer ?? null));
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
  clearInterval(watching);
  helper.close();
  await app.close();
  await signIn.stop();
  await files.stop();
  await db.stop();
  process.exit(0);
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void stop());
