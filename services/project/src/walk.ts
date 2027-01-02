import { createHmac, randomUUID } from "node:crypto";
import { beginRecovery, confirmRecovery, getRecovery, PhotoVault, type PhotoFiles } from "@herpages/vault-archive";
import { backUp, connectVault, createPhoneKeys, enrollPhone, httpService, listBackups, recoverWithWords, restoreBackup } from "@herpages/vault-backup";
import { VaultStore } from "@herpages/vault-core";
import { NodeSqliteDatabase } from "@herpages/vault-core/testing";
import { NodeAeadProvider } from "@herpages/vault-native/testing";
import { openAsOwner } from "./database.js";
import { person, ROLES } from "./person.js";
import { FOLDER, ownerSettings, PleaseFix, type OwnerSettings } from "./settings.js";
import { supabase } from "./supabase.js";
import { tryOut } from "./try.js";

/** The six digits an authenticator app would show now for this secret (RFC 6238). */
export function authenticatorCode(secret: string, at = Date.now()): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const letter of secret.replace(/=+$/, "").toUpperCase()) bits += letters.indexOf(letter).toString(2).padStart(5, "0");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const from = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(from) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

class MemoryFiles implements PhotoFiles {
  readonly files = new Map<string, Uint8Array>();
  write = async (name: string, bytes: Uint8Array) => void this.files.set(name, bytes);
  async read(name: string) {
    const file = this.files.get(name);
    if (!file) throw new Error("missing");
    return file;
  }
  remove = async (name: string) => void this.files.delete(name);
  list = async () => [...this.files.keys()];
}

interface Walker { email: string; token: string; authId: string; id: string; subject: string; assurance: string }
/** The service's answers, read as they come. Their shape is what the contract tests check, not this. */
type Json = any;
interface Answer { status: number; body: Json }
export interface Step { about: string; fault?: string }

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * Goes through every part of the service once, as people would, against the project itself:
 * the API, the worker and the storage are the real ones, the people are made up and leave again.
 * Only for a project marked for made-up people, like "pnpm project:try", which it starts itself.
 */
export async function walk(say: (line: string) => void, folder = FOLDER, owner: OwnerSettings = ownerSettings(folder), ports: { api?: number; web?: number; signIn?: number } = {}) {
  const running = await tryOut(() => undefined, folder, owner, ports);
  const api = `http://127.0.0.1:${ports.api ?? 3001}`;
  const project = supabase(owner);
  const run = randomUUID().slice(0, 8);
  const steps: Step[] = [];
  const people: Walker[] = [];
  const must = (right: unknown, words: string) => { if (!right) throw new Error(words); };

  async function step(about: string, work: () => Promise<void>) {
    try {
      await work();
      steps.push({ about });
      say(`OK       ${about}`);
    } catch (error) {
      const fault = (error as Error).message.replace(/\s+/g, " ").slice(0, 300);
      steps.push({ about, fault });
      say(`FAULT    ${about}: ${fault}`);
    }
  }

  async function call(method: "GET" | "POST" | "PUT", path: string, who?: { token: string } | null, body?: object): Promise<Answer> {
    const response = await fetch(`${api}${path}`, {
      method,
      headers: {
        ...(who ? { authorization: `Bearer ${who.token}` } : {}),
        ...(method !== "GET" ? { "idempotency-key": randomUUID() } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }
  const get = (who: Walker | null, path: string) => call("GET", path, who);
  const post = (who: Walker | null, path: string, body?: object) => call("POST", path, who, body);
  /** The answer, or what the service said instead, without anything a person typed. */
  async function expect(answer: Promise<Answer>, status: number, what: string): Promise<Json> {
    const { status: got, body } = await answer;
    must(got === status, `${what}: expected ${status}, the service answered ${got}${body?.code ? ` ${body.code}` : ""}`);
    return body;
  }

  async function signIn(email: string): Promise<string> {
    const { code } = await project.signIn(email);
    const entered = await project.enterCode(email, code);
    const token = (entered.value as { access_token?: string } | null)?.access_token;
    must(entered.ok && token, `the sign-in service did not accept the code (it answered ${entered.status})`);
    return token!;
  }

  async function newPerson(name: string, roles: (typeof ROLES)[number][] = []): Promise<Walker> {
    const email = `herpages-walk-${run}-${name}@example.com`;
    const made = await person([email, "--adult", ...roles.flatMap((role) => ["--role", role])], () => undefined, folder, owner);
    const entered = await project.enterCode(email, made.code);
    const token = (entered.value as { access_token?: string } | null)?.access_token;
    must(entered.ok && token, `the sign-in service did not accept the code for ${name} (it answered ${entered.status})`);
    const me = await expect(call("GET", "/v1/me", { token: token! }), 200, `${name}'s account`);
    const walker = { email, token: token!, authId: made.authId, id: me.id, subject: me.subject_id, assurance: me.assurance_reference };
    people.push(walker);
    return walker;
  }

  /** What the website's second step does: an authenticator is added and its code entered. */
  async function secondStep(who: Walker) {
    const headers = { apikey: owner.publishableKey, authorization: `Bearer ${who.token}` };
    const made = await project.ask("/auth/v1/factors", { method: "POST", headers, body: { factor_type: "totp", friendly_name: "HerPages workspace" } });
    const factor = made.value as { id?: string; totp?: { secret?: string } } | null;
    must(made.ok && factor?.id && factor.totp?.secret, `adding an authenticator was refused (${made.status})`);
    const asked = await project.ask(`/auth/v1/factors/${factor!.id}/challenge`, { method: "POST", headers, body: {} });
    must(asked.ok, `asking for the authenticator's code was refused (${asked.status})`);
    const proved = await project.ask(`/auth/v1/factors/${factor!.id}/verify`, { method: "POST", headers,
      body: { challenge_id: (asked.value as { id: string }).id, code: authenticatorCode(factor!.totp!.secret!) } });
    const token = (proved.value as { access_token?: string } | null)?.access_token;
    must(proved.ok && token, `the authenticator's code was refused (${proved.status})`);
    who.token = token!;
  }

  /** A change that has no answer worth reading. */
  async function done(answer: Promise<Answer>, what: string): Promise<void> {
    const { status, body } = await answer;
    must(status >= 200 && status < 300, `${what}: the service answered ${status}${body?.code ? ` ${body.code}` : ""}`);
  }

  const notices = new Map<string, string>();
  async function agree(who: Walker, purpose: string, more: object = {}): Promise<string> {
    const body = await expect(post(who, "/v1/consents", { subject_id: who.subject, purpose, notice_version: notices.get(purpose), assurance_reference: who.assurance, ...more }), 201, `agreeing to ${purpose}`);
    return body.receipt_id;
  }

  const aead = new NodeAeadProvider();
  const deps = { aead, newId: () => randomUUID(), now: () => new Date() };
  async function newPhone(who: Walker) {
    const keys = await createPhoneKeys(aead);
    const phone = { id: "", state: "", service: null as unknown as ReturnType<typeof httpService> };
    phone.service = httpService({ baseUrl: api, keys, aead, now: deps.now, accessToken: async () => who.token, deviceId: () => phone.id || null, wait: pause, fetch });
    const { device_id, state } = await enrollPhone(keys, phone.service);
    Object.assign(phone, { id: device_id, state });
    return phone;
  }

  try {
    for (let waited = 0; (await fetch(`${api}/ready`).then((r) => r.status, () => 0)) !== 200; waited++) {
      if (waited > 30) throw new PleaseFix("The API did not become ready.");
      await pause(1000);
    }

    let one!: Walker, two!: Walker, owning!: Walker, asha!: Walker, bina!: Walker;
    let org = "", listing = "", activity = "", program = "", application = "", circle = "", mentoring = "";

    await step("Five made-up people sign in with a code and have an account", async () => {
      one = await newPerson("staff-one", ["editor", "org_verifier", "moderator"]);
      two = await newPerson("staff-two", ["editor", "moderator"]);
      owning = await newPerson("organization");
      asha = await newPerson("asha");
      bina = await newPerson("bina");
      for (const { purpose, version } of (await expect(get(null, "/v1/notices"), 200, "the notices")).items) notices.set(purpose, version);
      must(notices.size >= 6, `only ${notices.size} notices are published`);
    });

    await step("Work for other people is refused until a second sign-in step, then allowed", async () => {
      const before = await get(one, "/v1/editorial/queue");
      must(before.body?.code === "SECOND_STEP_REQUIRED", `the editors' queue answered ${before.status} ${before.body?.code ?? ""} to a sign-in with one step`);
      for (const who of [one, two, owning]) await secondStep(who);
      await expect(get(one, "/v1/editorial/queue"), 200, "the editors' queue after the second step");
    });

    await step("An organization is made and checked by staff", async () => {
      org = (await expect(post(owning, "/v1/organizations", { name: `Made-up Foundation ${run}` }), 201, "making it")).id;
      await done(post(one, `/v1/organizations/${org}/decide`, { decision: "verified" }), "verifying it");
    });

    await step("A listing goes from draft to the public list, is reported by a visitor and taken down", async () => {
      const draft = await expect(post(owning, `/v1/organizations/${org}/opportunities`, {
        title: `Made-up science camp ${run}`, organizer: `Made-up Foundation ${run}`, source_url: "https://example.com/camp", application_url: "https://example.com/camp/apply",
        category: "learning", countries: ["IN"], mode: "remote", eligibility: { min_age: 14, max_age: 18, description: "Made-up eligibility" },
        cost_status: "free", deadline: new Date(Date.now() + 20 * 86_400_000).toISOString(), timezone: "Asia/Kolkata", is_demo: true }), 201, "the draft");
      listing = draft.id;
      must((await get(null, `/v1/catalog/opportunities/${listing}`)).status === 403, "a draft was readable by everybody");
      await expect(post(owning, `/v1/opportunities/${listing}/submit`, { expected_revision: 1 }), 200, "sending it to the editors");
      must((await post(owning, `/v1/opportunities/${listing}/publish`, { expected_revision: 1, reason: "I like it" })).status === 403, "the organization could publish its own listing");
      await expect(post(one, `/v1/opportunities/${listing}/publish`, { expected_revision: 1, reason: "Matches the source" }), 200, "publishing it");
      const shown = await expect(get(null, `/v1/catalog/opportunities/${listing}`), 200, "reading it without a sign-in");
      must(shown.title === `Made-up science camp ${run}`, "the public list shows another title");
      must((await post(null, `/v1/catalog/opportunities/${listing}/reports`, { reason: "expired" })).status === 204, "a visitor's report was not taken");
      const queue = await expect(get(one, "/v1/editorial/queue"), 200, "the editors' queue");
      must(queue.items.find((item: { id: string }) => item.id === listing)?.reports?.expired === 1, "the report did not reach the editors");
      await expect(post(one, `/v1/opportunities/${listing}/decide`, { expected_revision: 1, reason: "The walk is over", decision: "suspended" }), 200, "taking it down");
      must((await get(null, `/v1/catalog/opportunities/${listing}`)).status === 403, "it stayed public after it was taken down");
    });

    await step("An activity needs a second editor before every phone gets it, and is archived again", async () => {
      const made = await expect(post(one, "/v1/editorial/activities", {
        title: `Made-up cloud watching ${run}`, purpose: "Look up for a while.", themes: ["nature", "science"], min_age: 6, max_age: null, minutes: 20,
        materials: "A window or a garden.", steps: ["Choose a cloud.", "Watch it until it changes."], adaptations: "Listen to the wind instead.",
        safety: "Never look straight at the Sun.", source: "Written for a walk" }), 201, "the draft");
      activity = made.id;
      const url = `/v1/editorial/activities/${activity}`;
      await expect(post(one, `${url}/submit`, { expected_revision: 1 }), 200, "sending it");
      must((await post(one, `${url}/decide`, { expected_revision: 1, decision: "published", reason: "Tried it" })).status === 403, "its own author could publish it");
      await expect(post(two, `${url}/decide`, { expected_revision: 1, decision: "published", reason: "Tried it" }), 200, "the second editor publishing it");
      const listed = async () => (await expect(get(null, "/v1/catalog/activities"), 200, "the activities for every phone")).items.some((item: { id: string }) => item.id === activity);
      must(await listed(), "it is not in the list for phones");
      await expect(post(two, `${url}/decide`, { expected_revision: 1, decision: "archived", reason: "The walk is over" }), 200, "archiving it");
      must(!(await listed()), "it stayed in the list after it was archived");
    });

    await step("She applies to a program; only that organization reads her answers, and they are unreadable in the database", async () => {
      program = (await expect(post(owning, `/v1/organizations/${org}/programs`, { title: `Made-up mentoring ${run}`, min_age: null, max_age: null, allowed_fields: ["display_name", "statement"] }), 201, "the program")).id;
      await done(post(owning, `/v1/programs/${program}/state`, { state: "open" }), "opening it");
      const words = `I built a made-up weather station ${run}`;
      const send = () => post(asha, `/v1/programs/${program}/applications`, { applicant_id: asha.subject, answers: { display_name: "Example Person", statement: words } });
      must((await send()).body?.code === "CONSENT_REQUIRED", "an application was taken before she agreed");
      const receipt = await agree(asha, "program_application", { program_id: program });
      application = (await expect(send(), 201, "applying")).id;
      const read = await expect(get(owning, `/v1/applications/${application}/answers`), 200, "the organization reading it");
      must(read.answers.statement === words, "the organization read other words than she wrote");
      must((await get(bina, `/v1/applications/${application}/answers`)).status === 403, "somebody else could read her answers");
      const client = await openAsOwner(owner);
      try {
        const { rows } = await client.query("select encrypted_value from hp.application_fields where application_id = $1", [application]);
        must(rows.length === 2 && rows.every((row) => !(row.encrypted_value as Buffer).includes(Buffer.from(words))), "her answers can be read in the database");
      } finally {
        await client.end();
      }
      must((await expect(get(asha, "/v1/privacy/export"), 200, "her export")).applications[0]?.answers?.statement === words, "her export does not hold her answers");

      const invited = (await expect(post(asha, "/v1/delegations", { delegate_id: bina.id, application_id: application, days: 30 }), 201, "asking a helper")).id;
      must((await post(bina, `/v1/delegations/${invited}/answer`, { accept: true })).status === 204, "the helper could not accept");
      const seen = await expect(get(bina, "/v1/delegations"), 200, "what the helper sees");
      must(seen.progress?.[0]?.application_state === "submitted", "the helper does not see how far it is");
      must((await get(bina, `/v1/applications/${application}/answers`)).status === 403, "the helper could read her answers");

      must((await post(asha, `/v1/consents/${receipt}/withdraw`)).status === 202, "she could not take her agreement back");
      must((await get(owning, `/v1/applications/${application}/answers`)).status === 403, "the organization could still read her answers afterwards");
      await done(post(owning, `/v1/programs/${program}/state`, { state: "closed" }), "closing the program");
    });

    await step("Her Pages are saved encrypted in the project's storage and come back on a new phone with her words", async () => {
      await agree(asha, "encrypted_backup");
      const phone = await newPhone(asha);
      const store = await VaultStore.open(new NodeSqliteDatabase(), deps);
      const photos = new MemoryFiles();
      const page = await store.createPage({ title: `Made-up Page ${run} రైలు`, body: "A made-up day.", occurredOn: "2026-01-02", tags: [], isMilestone: false });
      await new PhotoVault(store, photos, aead, deps.newId).add(page.id, new Uint8Array(200_000).fill(7), "image/jpeg", "A made-up picture");
      const pending = await beginRecovery(store, aead, deps.newId);
      must(await confirmRecovery(store, pending, pending.ask.map((n) => pending.words[n - 1]!), deps.now()), "the recovery words were not confirmed");
      const vaultId = (await getRecovery(store))!.vaultId;
      await connectVault(store, phone.service, asha.subject);
      const saved = await backUp(store, photos, phone.service, deps, phone.id);
      must(saved.state === "saved", `the backup ended as ${saved.state}`);

      const fresh = await newPhone(asha);
      must(await listBackups(fresh.service, vaultId).then(() => false, () => true), "a phone that was not let in could list her backups");
      must(await recoverWithWords(pending.words.join(" "), vaultId, fresh.id, fresh.service, deps), "her words did not let the new phone in");
      const [snapshot] = await listBackups(fresh.service, vaultId);
      const restoredPhotos = new MemoryFiles();
      const restored = await restoreBackup(fresh.service, { vaultId, snapshot: snapshot!, key: pending.words.join(" ") }, { db: new NodeSqliteDatabase(), photos: restoredPhotos }, deps);
      const [back] = await restored.store.listPages({});
      must(back?.title === `Made-up Page ${run} రైలు` && back.body === "A made-up day.", "the Page did not come back as it was");
      const [media] = await restored.store.listMedia(back!.id);
      must((await new PhotoVault(restored.store, restoredPhotos, aead, deps.newId).read(media!)).length === 200_000, "the photo did not come back whole");
    });

    await step("Two members talk in a circle; a report, a moderator, an appeal and a second moderator settle it", async () => {
      circle = (await expect(post(one, "/v1/circles", { name: `Made-up circle ${run}`, about: "A made-up circle", rules: "Be kind. Keep other people's stories here." }), 201, "the circle")).id;
      await done(post(one, `/v1/circles/${circle}/state`, { state: "open" }), "opening it");
      for (const [who, name] of [[asha, "Made-up A"], [bina, "Made-up B"]] as const) {
        await agree(who, "adult_community");
        await expect(post(who, `/v1/circles/${circle}/join`, { name }), 201, "joining");
      }
      const written = (await expect(post(bina, `/v1/circles/${circle}/posts`, { text: "Unkind made-up words" }), 201, "writing")).id;
      const seen = (await expect(get(asha, `/v1/circles/${circle}/posts`), 200, "reading")).items;
      must(seen.length === 1 && seen[0].alias === "Made-up B" && !JSON.stringify(seen).includes(bina.id), "the other member sees more than the chosen name");
      must((await post(asha, `/v1/posts/${written}/report`, { category: "harassment" })).status === 204, "the report was not taken");
      const queue = await expect(get(one, "/v1/moderation/cases"), 200, "the moderators' queue");
      must(queue.staffed === true, "the queue says nobody is on duty");
      const found = queue.items.find((item: { category: string }) => item.category === "harassment");
      must(found, "the report did not reach the moderators");
      must((await post(one, `/v1/moderation/cases/${found.id}/take`)).status < 300, "the moderator could not take the case");
      const file = await expect(get(one, `/v1/moderation/cases/${found.id}`), 200, "the case");
      must(file.evidence === "Unkind made-up words" && ![asha.id, bina.id, asha.subject, bina.subject].some((secret) => JSON.stringify(file).includes(secret)), "the case shows who the members are");
      must((await post(one, `/v1/moderation/cases/${found.id}/decide`, { action: "remove_post", reason: "Unkind to another member" })).status === 204, "the decision was not taken");
      must((await expect(get(asha, `/v1/circles/${circle}/posts`), 200, "reading again")).items.length === 0, "the removed words are still shown");
      const [decision] = (await expect(get(bina, "/v1/moderation/decisions"), 200, "her decisions")).items;
      must(decision?.action === "remove_post", "she is not told what was decided");
      must((await post(bina, `/v1/moderation/decisions/${decision.id}/appeal`, { text: "I was joking" })).status === 204, "the appeal was not taken");
      must((await post(one, `/v1/moderation/cases/${found.id}/take`)).status >= 400, "the same moderator could take the appeal");
      must((await post(two, `/v1/moderation/cases/${found.id}/take`)).status < 300, "the second moderator could not take the appeal");
      must((await post(two, `/v1/moderation/cases/${found.id}/decide-appeal`, { overturn: true, reason: "It was a joke" })).status === 204, "the appeal was not decided");
      must((await expect(get(asha, `/v1/circles/${circle}/posts`), 200, "reading at the end")).items.length === 1, "the words did not come back after the appeal");
      await done(post(one, `/v1/circles/${circle}/state`, { state: "closed" }), "closing the circle");
    });

    await step("A mentor is checked by the organization before anybody can ask her, then talks with one member", async () => {
      mentoring = (await expect(post(owning, `/v1/organizations/${org}/mentor-programs`, { title: `Back to work ${run}`, scope: "Talking about returning to paid work", boundaries: "No money, no meetings at home.", weeks: 8 }), 201, "the program")).id;
      await done(post(owning, `/v1/mentor-programs/${mentoring}/state`, { state: "open" }), "opening it");
      const mentor = (await expect(post(bina, `/v1/mentor-programs/${mentoring}/mentors`, { name: "Made-up mentor", offers: "Ten years in a made-up office", places: 1 }), 201, "offering")).id;
      must((await expect(get(asha, `/v1/mentor-programs/${mentoring}/mentors`), 200, "the mentors")).items.length === 0, "an unchecked mentor is shown");
      must((await post(owning, `/v1/mentors/${mentor}/accept`, { checks: [{ what: "references", on: "2026-12-01" }] })).status === 204, "the organization could not accept her");
      must((await expect(get(asha, `/v1/mentor-programs/${mentoring}/mentors`), 200, "the mentors")).items.length === 1, "the checked mentor is not shown");
      const asked = await expect(post(asha, `/v1/mentors/${mentor}/requests`, { name: "Made-up mentee" }), 201, "asking her");
      const { circle_id } = await expect(post(bina, `/v1/mentorships/${asked.id}/answer`, { accept: true }), 200, "her answer");
      await expect(post(asha, `/v1/circles/${circle_id}/posts`, { text: "Hello" }), 201, "writing to her");
      must((await get(owning, `/v1/circles/${circle_id}/posts`)).status === 403, "the organization could read their conversation");
      must((await post(asha, `/v1/mentorships/${asked.id}/end`)).status === 204, "she could not end it");
      await done(post(owning, `/v1/mentor-programs/${mentoring}/state`, { state: "closed" }), "closing it");
    });

    await step("A check-in with a trusted person starts only while the worker watches, and says how far a message got", async () => {
      await agree(asha, "adult_safety_session");
      const contact = (await expect(post(asha, "/v1/safety/contacts", { account_id: bina.id }), 201, "choosing her")).id;
      must((await post(bina, `/v1/safety/contacts/${contact}/answer`, { accept: true })).status === 204, "she could not accept");
      const start = { contacts: [contact], minutes: 60, check_in_every_minutes: 15, share_position: false };
      let started: Answer = await post(asha, "/v1/safety/sessions", start);
      // The worker says every minute that it is watching. Nothing starts before it has.
      for (let waited = 0; started.body?.code === "DEPENDENCY_UNAVAILABLE" && waited < 18; waited++) {
        await pause(5000);
        started = await post(asha, "/v1/safety/sessions", start);
      }
      must(started.status === 201, `it did not start: ${started.status} ${started.body?.code ?? ""}`);
      const id = started.body.id;
      must((await expect(get(asha, "/v1/safety/session"), 200, "her session")).session?.watched === true, "it says nobody is watching");
      must((await post(asha, `/v1/safety/sessions/${id}/check-in`)).status === 200, "the check-in was not taken");
      must((await post(bina, `/v1/safety/sessions/${id}/alert`)).status === 403, "somebody else could raise her alert");
      must((await post(asha, `/v1/safety/sessions/${id}/alert`)).status === 202, "her alert was not taken");
      must((await post(bina, `/v1/safety/shared/${id}/acknowledge`)).status === 204, "her person could not say she saw it");
      must((await expect(get(asha, "/v1/safety/session"), 200, "her session")).session?.contacts?.[0]?.message === "acknowledged", "she is not told that it was seen");
      must((await post(asha, `/v1/safety/sessions/${id}/end`, { all_right: true })).status === 204, "she could not end it");
    });

    await step("The AI helper says plainly that no supplier is connected", async () => {
      await agree(asha, "adult_ai_selected");
      const asked = await post(asha, "/v1/ai/previews", { purpose: "explain_opportunity", opportunity_id: listing, question: "who_can_apply" });
      must(asked.body?.code === "DEPENDENCY_UNAVAILABLE", `it answered ${asked.status} ${asked.body?.code ?? ""}`);
    });

    await step("She takes everything the service holds about her", async () => {
      const mine = await expect(get(asha, "/v1/privacy/export"), 200, "her export");
      must(mine.circles?.length >= 1 && mine.consents?.length >= 4 && mine.devices?.length === 2, `her export leaves out circles, agreements or phones: ${Object.entries(mine).map(([name, value]) => `${name} ${Array.isArray(value) ? value.length : typeof value}`).join(", ")}`);
      must(typeof mine.not_included === "string", "it does not say that her Pages are not in it");
      must(typeof (await expect(get(asha, "/v1/plan"), 200, "her plan")) === "object", "she cannot see her plan");
    });

    await step("All five leave; the service forgets them and the worker removes their sign-ins", async () => {
      for (const who of people) {
        who.token = await signIn(who.email);
        const left = await post(who, "/v1/privacy/deletions", { scope: "account", resource_id: who.id });
        must(left.status === 202, `${who.email.split("-").at(-1)!.split("@")[0]} could not leave: ${left.status} ${left.body?.code ?? ""}`);
        must((await get(who, "/v1/me")).status === 401, "an account that left could still sign in");
      }
      for (let waited = 0; ; waited += 5) {
        const there = await Promise.all(people.map((who) => project.ask(`/auth/v1/admin/users/${who.authId}`).then((answer) => answer.status !== 404)));
        if (!there.some(Boolean)) break;
        must(waited < 120, `${there.filter(Boolean).length} sign-ins were still there after two minutes`);
        await pause(5000);
      }
      people.length = 0;
    });
  } finally {
    // Whatever went wrong, no made-up sign-in stays behind.
    for (const who of people) await project.removeSignIn(who.authId).catch(() => undefined);
    await running.stop();
  }
  const faults = steps.filter((one) => one.fault).length;
  say(faults === 0 ? `\nAll ${steps.length} parts work against this project.` : `\n${faults} of ${steps.length} parts did not work.`);
  return { steps, faults };
}
