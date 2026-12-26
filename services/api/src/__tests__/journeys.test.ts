import { activity, listing } from "@herpages/service-db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WEBSITE_KEY, startWorld, type Visitor, type World } from "./world.js";

let w: World;
let editor: Visitor;
let owner: Visitor;
let org: string;
const NOTICE = "v1";

const post = (who: Visitor, url: string, body?: object) => w.call("POST", url, { token: who.token, body });
const get = (who: Visitor, url: string) => w.call("GET", url, { token: who.token });
async function staff(role: string) {
  const v = await w.visitor();
  await w.db.privileged.asOperator((q) => q.rows("select hp.grant_staff_role($1, $2, 30)", [v.principal, role]));
  return v;
}

beforeAll(async () => {
  w = await startWorld();
  await w.db.admin.query(`insert into hp.notices select p, $1, repeat('a', 64), true, 'synthetic test'
    from unnest(array['program_application','child_history']) p`, [NOTICE]);
  editor = await staff("editor");
  owner = await w.visitor();
  org = (await post(owner, "/v1/organizations", { name: "Made-up Foundation" })).body.id;
  await post(await staff("org_verifier"), `/v1/organizations/${org}/decide`, { decision: "verified" });
});
afterAll(() => w?.stop());

describe("an opportunity, from an organization's draft to the public catalog", () => {
  it("is written, sent, checked, published, corrected and taken down", async () => {
    const draft = await post(owner, `/v1/organizations/${org}/opportunities`, listing());
    expect(draft).toMatchObject({ status: 201, body: { status: "draft", verified_at: null } });
    const url = `/v1/opportunities/${draft.body.id}`;
    expect((await w.call("GET", `/v1/catalog/opportunities/${draft.body.id}`)).status).toBe(403);

    expect((await post(owner, `${url}/publish`, { expected_revision: 1, reason: "I like it" })).status).toBe(403);
    expect((await post(owner, `${url}/submit`, { expected_revision: 1 })).body.status).toBe("under_review");
    expect((await get(editor, "/v1/editorial/queue")).body.items[0].id).toBe(draft.body.id);
    expect((await post(editor, `${url}/publish`, { expected_revision: 1, reason: "Matches the source" })).body.status).toBe("published");
    expect((await w.call("GET", "/v1/catalog/opportunities")).body.items.map((i: { id: string }) => i.id)).toContain(draft.body.id);

    const changed = await w.call("PUT", url, { token: owner.token, body: { expected_revision: 1, listing: listing({ cost_status: "paid" }) } });
    expect(changed.body).toMatchObject({ status: "under_review", revision: 2 });
    expect((await w.call("GET", `/v1/catalog/opportunities/${draft.body.id}`)).status).toBe(403);
    await post(editor, `${url}/publish`, { expected_revision: 2, reason: "Price now stated" });
    await post(editor, `${url}/decide`, { expected_revision: 2, reason: "Organizer cancelled it", decision: "suspended" });
    expect((await w.call("GET", `/v1/catalog/opportunities/${draft.body.id}`)).status).toBe(403);

    const history = (await get(owner, `${url}/history`)).body;
    expect(history.revisions).toHaveLength(2);
    expect(history.decisions.map((d: { decision: string }) => d.decision)).toEqual(["published", "published", "suspended"]);
  });

  it("goes to the top of the editors' queue when someone reports an unsafe request, until an editor answers", async () => {
    const make = async (title: string) => {
      const { body } = await post(owner, `/v1/organizations/${org}/opportunities`, listing({ title }));
      await post(owner, `/v1/opportunities/${body.id}/submit`, { expected_revision: 1 });
      return body.id as string;
    };
    const [id, waiting] = [await make("Reported"), await make("Waiting")];
    const report = (reason: string, from = "10.9.0.1", listingId = id) =>
      w.call("POST", `/v1/catalog/opportunities/${listingId}/reports`, { body: { reason }, from });
    expect((await report("unsafe_request")).status).toBe(403);
    await post(editor, `/v1/opportunities/${id}/publish`, { expected_revision: 1, reason: "Checked" });
    expect((await report("unsafe_request")).status).toBe(204);
    expect((await report("because I say so")).status).toBe(400);
    await report("expired");
    const [first] = (await get(editor, "/v1/editorial/queue")).body.items;
    expect(first).toMatchObject({ id, reports: { unsafe_request: 1, expired: 1 } });
    expect((await get(editor, `/v1/opportunities/${id}`)).body.reports).toEqual({ unsafe_request: 1, expired: 1 });
    // An organization is not told, and a report takes nothing down by itself.
    const own = (await get(owner, `/v1/organizations/${org}/opportunities`)).body.items.find((o: { id: string }) => o.id === id);
    expect(own).toMatchObject({ status: "published" });
    expect(own.reports).toBeUndefined();
    const read = await get(owner, `/v1/opportunities/${id}`);
    expect(read.body).toMatchObject({ id, revision: 1, status: "published" });
    expect(read.body.reports).toBeUndefined();
    expect((await get(await w.visitor(), `/v1/opportunities/${waiting}`)).status).toBe(403);
    expect((await post(owner, `/v1/opportunities/${id}/recheck`, { expected_revision: 1, reason: "All fine" })).status).toBe(403);
    expect((await post(editor, `/v1/opportunities/${id}/recheck`, { expected_revision: 1, reason: "Asked the organizer; it is right" })).body.status).toBe("published");
    const queue = (await get(editor, "/v1/editorial/queue")).body.items;
    expect(queue.find((o: { id: string }) => o.id === id).reports).toEqual({});
    expect(queue.findIndex((o: { id: string }) => o.id === waiting)).toBeLessThan(queue.findIndex((o: { id: string }) => o.id === id));
    for (let i = 0; i < 5; i++) await report("other", "10.9.0.2");
    expect((await report("other", "10.9.0.2")).status).toBe(429);
    // The website speaks for many visitors from one address. Nobody else can claim to.
    const through = (headers: Record<string, string>) =>
      w.call("POST", `/v1/catalog/opportunities/${id}/reports`, { body: { reason: "other" }, from: "10.9.0.2", headers });
    expect((await through({ "x-website-key": WEBSITE_KEY, "x-visitor": "10.9.0.3" })).status).toBe(204);
    expect((await through({ "x-website-key": "guess", "x-visitor": "10.9.0.4" })).status).toBe(429);
    expect((await through({ "x-visitor": "10.9.0.4", "x-forwarded-for": "10.9.0.4" })).status).toBe(429);
  });

  it("is refused when the client tries to set its own status", async () => {
    const res = await post(owner, `/v1/organizations/${org}/opportunities`, { ...listing(), status: "published" });
    expect(res.status).toBe(400);
  });

  it("is listed page by page without repeats or gaps", async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      const { body } = await post(owner, `/v1/organizations/${org}/opportunities`, listing({ title: `Page test ${i}`, deadline: i % 2 ? null : listing().deadline }));
      await post(owner, `/v1/opportunities/${body.id}/submit`, { expected_revision: 1 });
      await post(editor, `/v1/opportunities/${body.id}/publish`, { expected_revision: 1, reason: "Checked" });
      ids.push(body.id);
    }
    const seen: string[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const page: { body: { items: { id: string }[]; next_cursor: string | null } } =
        await w.call("GET", `/v1/catalog/opportunities?limit=2${cursor && `&cursor=${cursor}`}`);
      seen.push(...page.body.items.map((i) => i.id));
      cursor = page.body.next_cursor;
    }
    expect(new Set(seen).size).toBe(seen.length);
    expect(ids.every((id) => seen.includes(id))).toBe(true);
    expect((await w.call("GET", "/v1/catalog/opportunities?cursor=bm9wZQ")).status).toBe(400);
  });
});

describe("an activity, from an editor's draft to every phone", () => {
  it("needs a second editor, and changing it takes it back", async () => {
    const second = await staff("editor");
    expect((await post(owner, "/v1/editorial/activities", activity())).status).toBe(403);
    expect((await get(owner, "/v1/editorial/activities")).status).toBe(403);
    const made = await post(editor, "/v1/editorial/activities", activity());
    expect(made).toMatchObject({ status: 201, body: { status: "draft", revision: 1 } });
    const url = `/v1/editorial/activities/${made.body.id}`;
    const decide = (who: Visitor, decision: string, expected_revision = 1) => post(who, `${url}/decide`, { expected_revision, decision, reason: "Tried it" });
    await post(editor, `${url}/submit`, { expected_revision: 1 });
    expect((await decide(editor, "published")).body.code).toBe("FORBIDDEN");
    const listed = async () => (await w.call("GET", "/v1/catalog/activities")).body.items.map((a: { id: string }) => a.id);
    expect(await listed()).not.toContain(made.body.id);
    expect((await decide(second, "published")).body.status).toBe("published");
    expect(await listed()).toContain(made.body.id);

    const seen = (await get(second, url)).body;
    expect(seen).toMatchObject({ yours: false, decisions: [{ decision: "published" }] });
    expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${editor.principal}|${second.principal}`));
    expect((await get(editor, url)).body.yours).toBe(true);

    const changed = await w.call("PUT", url, { token: editor.token, body: { expected_revision: 1, activity: activity({ minutes: 25 }) } });
    expect(changed.body).toMatchObject({ status: "under_review", revision: 2 });
    expect(await listed()).not.toContain(made.body.id);
    expect((await post(editor, "/v1/editorial/activities", { ...activity(), author: "me" })).status).toBe(400);
  });
});

describe("applying to a program", () => {
  async function program() {
    const { body } = await post(owner, `/v1/organizations/${org}/programs`, {
      title: "Made-up mentoring", min_age: null, max_age: null, allowed_fields: ["display_name", "statement"] });
    await post(owner, `/v1/programs/${body.id}/state`, { state: "open" });
    return body.id as string;
  }

  it("shares the chosen answers with that organization, until the person changes their mind", async () => {
    const id = await program();
    const person = await w.visitor();
    const words = "I built a made-up weather station";
    const send = () => post(person, `/v1/programs/${id}/applications`, { applicant_id: person.subject, answers: { display_name: "Example Person", statement: words } });
    expect((await send()).body.code).toBe("CONSENT_REQUIRED");
    const consent = await post(person, "/v1/consents", { subject_id: person.subject, purpose: "program_application",
      notice_version: NOTICE, assurance_reference: person.assurance, program_id: id });
    const made = await send();
    expect(made.status).toBe(201);

    // Not readable in the database itself.
    const { rows } = await w.db.admin.query("select encrypted_value from hp.application_fields where application_id = $1", [made.body.id]);
    expect(rows.every((r) => !(r.encrypted_value as Buffer).includes(Buffer.from(words)))).toBe(true);

    expect((await get(owner, `/v1/programs/${id}/applications`)).body.items).toHaveLength(1);
    expect((await get(owner, `/v1/applications/${made.body.id}/answers`)).body.answers.statement).toBe(words);
    expect((await get(await w.visitor(), `/v1/applications/${made.body.id}/answers`)).status).toBe(403);

    const mine = (await get(person, "/v1/privacy/export")).body;
    expect(mine.applications[0].answers.statement).toBe(words);

    expect((await post(person, `/v1/consents/${consent.body.receipt_id}/withdraw`)).status).toBe(202);
    expect((await get(owner, `/v1/programs/${id}/applications`)).body.items).toHaveLength(0);
    expect((await get(owner, `/v1/applications/${made.body.id}/answers`)).status).toBe(403);
    expect((await get(person, "/v1/applications")).body.items[0].state).toBe("withdrawn");
  });

  it("tells her who would read it, and keeps saying so after the program closed", async () => {
    const id = await program();
    const [person, other] = [await w.visitor(), await w.visitor()];
    const { organizer } = (await get(person, "/v1/programs")).body.items.find((p: { id: string }) => p.id === id);
    expect(organizer).toBe((await get(owner, "/v1/organizations")).body.items.find((o: { id: string }) => o.id === org).name);
    await post(person, "/v1/consents", { subject_id: person.subject, purpose: "program_application",
      notice_version: NOTICE, assurance_reference: person.assurance, program_id: id });
    await post(person, `/v1/programs/${id}/applications`, { applicant_id: person.subject, answers: { display_name: "Example Person" } });
    await post(owner, `/v1/programs/${id}/state`, { state: "closed" });
    expect((await get(person, "/v1/applications")).body.items).toMatchObject([{ program_id: id, program_title: "Made-up mentoring", organizer }]);
    expect((await get(other, "/v1/programs")).body.items.map((p: { id: string }) => p.id)).not.toContain(id);
    expect(await w.db.api.asUser(other.principal, (q) => q.rows("select * from hp.program_label($1)", [id]))).toEqual([]);
    expect(await w.db.api.asUser(other.principal, (q) => q.rows("select * from hp.mentor_program_label($1)", [id]))).toEqual([]);
  });

  it("lets one adult she chose see how far it is, and nothing else", async () => {
    const id = await program();
    const [person, helper, other] = [await w.visitor(), await w.visitor(), await w.visitor()];
    await post(person, "/v1/consents", { subject_id: person.subject, purpose: "program_application", notice_version: NOTICE, assurance_reference: person.assurance, program_id: id });
    const application = (await post(person, `/v1/programs/${id}/applications`, { applicant_id: person.subject, answers: { statement: "canary words" } })).body.id;
    const invite = (who: string, by = person) => post(by, "/v1/delegations", { delegate_id: who, application_id: application, days: 30 });
    expect((await invite(person.principal)).body.code).toBe("VALIDATION_ERROR");
    expect((await invite(helper.principal, other)).body.code).toBe("FORBIDDEN");
    const made = (await invite(helper.principal)).body.id;
    expect((await get(person, "/v1/delegations")).body.items).toMatchObject([{ id: made, state: "invited", you_gave_it: true, application_id: application }]);
    expect((await get(helper, "/v1/delegations")).body).toMatchObject({ items: [{ id: made, you_gave_it: false, application_id: null }], progress: [] });
    expect((await post(person, `/v1/delegations/${made}/answer`, { accept: true })).body.code).toBe("CONFLICT");
    expect((await post(other, `/v1/delegations/${made}/answer`, { accept: true })).body.code).toBe("FORBIDDEN");
    expect((await post(helper, `/v1/delegations/${made}/answer`, { accept: true })).status).toBe(204);
    expect((await get(helper, "/v1/delegations")).body.progress).toEqual([{ delegation_id: made, application_state: "submitted" }]);
    expect((await get(helper, `/v1/applications/${application}/answers`)).status).toBe(403);
    expect((await get(helper, "/v1/applications")).body.items).toEqual([]);
    expect((await get(other, "/v1/delegations")).body).toEqual({ items: [], progress: [] });
    expect((await post(person, `/v1/delegations/${made}/answer`, { accept: false })).status).toBe(204);
    expect((await get(helper, "/v1/delegations")).body.progress).toEqual([]);
  });

  it("does not open an answer that was moved to someone else's application", async () => {
    const id = await program();
    const made: string[] = [];
    for (let i = 0; i < 2; i++) {
      const p = await w.visitor();
      await post(p, "/v1/consents", { subject_id: p.subject, purpose: "program_application", notice_version: NOTICE, assurance_reference: p.assurance, program_id: id });
      made.push((await post(p, `/v1/programs/${id}/applications`, { applicant_id: p.subject, answers: { statement: `Person ${i}` } })).body.id);
    }
    await w.db.admin.query(`update hp.application_fields set encrypted_value =
      (select encrypted_value from hp.application_fields where application_id = $1) where application_id = $2`, made);
    expect((await get(owner, `/v1/applications/${made[1]}/answers`)).body.code).toBe("INTEGRITY_FAILURE");
  });

  it("gives the organization rounded totals only", async () => {
    const id = await program();
    expect((await get(owner, `/v1/programs/${id}/report`)).body.total).toBe("under 10");
  });
});

describe("a guardian", () => {
  it("asks, is verified, consents for the child and can stop", async () => {
    const guardian = await w.visitor();
    const { id } = (await post(guardian, "/v1/relationships")).body;
    const [relationship] = (await get(guardian, "/v1/relationships")).body.items;
    expect(relationship).toMatchObject({ id, state: "assurance_pending", assurance_reference: null });
    const consent = { subject_id: relationship.subject_id, purpose: "child_history", notice_version: NOTICE, assurance_reference: "synthetic-evidence" };
    expect((await post(guardian, "/v1/consents", consent)).status).toBe(403);
    await w.db.privileged.asAssuranceAdapter(async (q) => {
      await q.rows("select hp.record_age_assurance($1, 'minor', 'synthetic-minor')", [relationship.subject_id]);
      await q.rows("select hp.verify_guardianship($1, true, 'synthetic-evidence')", [id]);
    });
    expect((await get(guardian, "/v1/relationships")).body.items[0].assurance_reference).toBe("synthetic-evidence");
    expect((await post(guardian, "/v1/consents", consent)).status).toBe(201);
    expect((await post(guardian, "/v1/consents", { ...consent, purpose: "adult_ai_selected" })).status).toBe(403);
    expect((await post(guardian, `/v1/relationships/${id}/suspend`, {})).status).toBe(202);
    expect((await post(guardian, "/v1/consents", consent)).status).toBe(403);
    expect((await get(guardian, "/v1/consents")).body.items[0].state).toBe("withdrawn");
  });
});

describe("work done for other people", () => {
  it("needs a second sign-in step, for organizations and for staff", async () => {
    const weak = async (who: Visitor) => ({ ...who, token: await w.sign(who.authId, { claims: { aal: "aal1" } }) });
    const [o, e] = [await weak(owner), await weak(editor)];
    for (const url of [`/v1/organizations/${org}/opportunities`, `/v1/organizations/${org}/members`]) {
      expect((await get(o, url)).body.code, url).toBe("SECOND_STEP_REQUIRED");
    }
    expect((await post(o, `/v1/organizations/${org}/opportunities`, listing())).body.code).toBe("SECOND_STEP_REQUIRED");
    expect((await get(e, "/v1/editorial/queue")).body.code).toBe("SECOND_STEP_REQUIRED");
    // Their own account still works.
    expect((await get(o, "/v1/me")).status).toBe(200);
  });
});
