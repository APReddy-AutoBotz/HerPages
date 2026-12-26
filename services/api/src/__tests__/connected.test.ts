import type { AssistantProvider } from "@herpages/assistance";
import { listing } from "@herpages/service-db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startWorld, type Visitor, type World } from "./world.js";

const NOTICE = "v1";
const complete = vi.fn<AssistantProvider["complete"]>();
const assistant: AssistantProvider = {
  name: "Stand-in", model: "none", keeps: "Nothing. It is a test.", micros: { input: 3000, output: 15000 }, complete,
};
let w: World;
let mo: Visitor;
let mina: Visitor;
let owner: Visitor;
let org: string;

const post = (who: Visitor, url: string, body?: object, key?: string) => w.call("POST", url, { token: who.token, body, ...(key ? { key } : {}) });
const get = (who: Visitor, url: string) => w.call("GET", url, { token: who.token });
const operate = (sql: string, values: unknown[] = []) => w.db.privileged.asOperator((q) => q.rows(sql, values));
const agree = async (who: Visitor, purpose: string) => {
  const { status, body } = await post(who, "/v1/consents", { subject_id: who.subject, purpose, notice_version: NOTICE, assurance_reference: who.assurance });
  expect(status).toBe(201);
  return body.receipt_id as string;
};
async function staff(role: string) {
  const v = await w.visitor();
  await operate("select hp.grant_staff_role($1, $2, 30)", [v.principal, role]);
  return v;
}
/** The same person, signed in without a second step. */
const oneStep = async (who: Visitor): Promise<Visitor> => ({ ...who, token: await w.sign(who.authId, { claims: { aal: "aal1" } }) });

beforeAll(async () => {
  w = await startWorld(undefined, undefined, assistant);
  await w.db.admin.query(`insert into hp.notices select p, $1, repeat('a', 64), true, 'synthetic test'
    from unnest(array['adult_community','adult_safety_session','adult_ai_selected']) p`, [NOTICE]);
  [mo, mina] = [await staff("moderator"), await staff("moderator")];
  await operate("select hp.set_moderation_cover(now() - interval '1 minute', now() + interval '7 days')");
  await operate("select hp.set_assistance_budget(100000000)");
  owner = await w.visitor();
  org = (await post(owner, "/v1/organizations", { name: "Made-up Foundation" })).body.id;
  await post(await staff("org_verifier"), `/v1/organizations/${org}/decide`, { decision: "verified" });
});
afterAll(() => w?.stop());

const RULES = { name: "Starting again", about: "A made-up circle", rules: "Be kind. Keep other people's stories here." };
async function circleOf(...people: Visitor[]) {
  const { id } = (await post(mo, "/v1/circles", { ...RULES, name: `Circle ${Math.random()}` })).body;
  await post(mo, `/v1/circles/${id}/state`, { state: "open" });
  for (const [i, who] of people.entries()) {
    await agree(who, "adult_community");
    expect((await post(who, `/v1/circles/${id}/join`, { name: `Made-up ${i}` })).status).toBe(201);
  }
  return id as string;
}

describe("circles, from joining to an appeal", () => {
  it("lets two members talk, and a moderator, an appeal and a second moderator settle a report", async () => {
    const [ana, bo] = [await w.visitor(), await w.visitor()];
    const circle = await circleOf(ana, bo);
    expect((await get(ana, "/v1/circles")).body.items.find((c: { id: string }) => c.id === circle)).toMatchObject({ your_name: "Made-up 0", open_for_writing: true });
    const { id } = (await post(bo, `/v1/circles/${circle}/posts`, { text: "Unkind made-up words" })).body;
    await post(bo, `/v1/circles/${circle}/posts`, { text: "Write to me at x@y.example" });
    const seen = (await get(ana, `/v1/circles/${circle}/posts`)).body.items;
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ id, alias: "Made-up 1", mine: false });

    expect((await post(ana, `/v1/posts/${id}/report`, { category: "harassment" })).status).toBe(204);
    const queue = (await get(mo, "/v1/moderation/cases")).body;
    expect(queue.staffed).toBe(true);
    const found = queue.items.find((c: { category: string }) => c.category === "harassment");
    expect((await get(await oneStep(mo), "/v1/moderation/cases")).body.code).toBe("SECOND_STEP_REQUIRED");
    expect((await get(ana, "/v1/moderation/cases")).status).toBe(403);
    expect((await get(mo, `/v1/moderation/cases/${found.id}`)).status).toBe(403);
    await post(mo, `/v1/moderation/cases/${found.id}/take`);
    const file = (await get(mo, `/v1/moderation/cases/${found.id}`)).body;
    expect(file).toMatchObject({ evidence: "Unkind made-up words", alias: "Made-up 1" });
    for (const secret of [ana.principal, bo.principal, ana.subject, bo.subject]) expect(JSON.stringify(file)).not.toContain(secret);
    expect((await post(mo, `/v1/moderation/cases/${found.id}/decide`, { action: "remove_post", reason: "Unkind to another member" })).status).toBe(204);

    const [decision] = (await get(bo, "/v1/moderation/decisions")).body.items;
    expect(decision).toMatchObject({ action: "remove_post", reason: "Unkind to another member" });
    expect((await post(bo, `/v1/moderation/decisions/${decision.id}/appeal`, { text: "I was joking" })).status).toBe(204);
    expect((await post(mo, `/v1/moderation/cases/${found.id}/take`)).status).toBeGreaterThanOrEqual(400);
    await post(mina, `/v1/moderation/cases/${found.id}/take`);
    expect((await post(mina, `/v1/moderation/cases/${found.id}/decide-appeal`, { overturn: true, reason: "It was a joke" })).status).toBe(204);
    expect((await get(ana, `/v1/circles/${circle}/posts`)).body.items.map((p: { id: string }) => p.id)).toEqual([id]);
    expect((await get(ana, "/v1/reports")).body.items).toMatchObject([{ category: "harassment", looked_at: true }]);
  });

  it("lets a person block, take her words with her and remove them all", async () => {
    const [ana, bo] = [await w.visitor(), await w.visitor()];
    const circle = await circleOf(ana, bo);
    await post(ana, `/v1/circles/${circle}/posts`, { text: "My made-up story" });
    const [item] = (await get(bo, `/v1/circles/${circle}/posts`)).body.items;
    expect((await post(bo, `/v1/members/${item.member_id}/block`)).status).toBe(204);
    expect((await get(bo, `/v1/circles/${circle}/posts`)).body.items).toEqual([]);
    expect((await get(bo, "/v1/blocks")).body.items).toMatchObject([{ member_id: item.member_id }]);
    await post(bo, `/v1/members/${item.member_id}/unblock`);
    expect((await get(ana, "/v1/privacy/export")).body.circles[0].posts[0].text).toBe("My made-up story");
    expect((await post(ana, "/v1/privacy/deletions", { scope: "community_content", resource_id: bo.principal })).status).toBe(403);
    expect((await post(ana, "/v1/privacy/deletions", { scope: "community_content", resource_id: ana.principal })).status).toBe(202);
    expect((await get(bo, `/v1/circles/${circle}/posts`)).body.items).toEqual([]);
    expect((await get(ana, `/v1/circles/${circle}/posts`)).status).toBe(403);
  });

  it("brings a member and a checked mentor together in a conversation of two", async () => {
    const [mentor, mentee] = [await w.visitor(), await w.visitor()];
    for (const who of [mentor, mentee]) await agree(who, "adult_community");
    const { id: program } = (await post(owner, `/v1/organizations/${org}/mentor-programs`,
      { title: "Back to work", scope: "Talking about returning to paid work", boundaries: "No money, no meetings at home.", weeks: 8 })).body;
    await post(owner, `/v1/mentor-programs/${program}/state`, { state: "open" });
    expect((await get(mentee, "/v1/mentor-programs")).body.items).toContainEqual(expect.objectContaining({ id: program, organizer: "Made-up Foundation" }));
    const { id } = (await post(mentor, `/v1/mentor-programs/${program}/mentors`, { name: "Made-up mentor", offers: "Ten years in a made-up office", places: 1 })).body;
    expect((await get(mentee, `/v1/mentor-programs/${program}/mentors`)).body.items).toEqual([]);
    expect((await get(owner, "/v1/mentors")).body.items).toMatchObject([{ id, yours: false }]);
    expect((await post(owner, `/v1/mentors/${id}/accept`, { checks: [{ what: "references", on: "2026-12-01" }] })).status).toBe(204);
    expect((await get(mentee, `/v1/mentor-programs/${program}/mentors`)).body.items).toMatchObject([{ id, checked_by: "Made-up Foundation" }]);
    const asked = (await post(mentee, `/v1/mentors/${id}/requests`, { name: "Made-up mentee" })).body;
    const { circle_id } = (await post(mentor, `/v1/mentorships/${asked.id}/answer`, { accept: true })).body;
    expect((await post(mentee, `/v1/circles/${circle_id}/posts`, { text: "Hello" })).status).toBe(201);
    expect((await get(owner, `/v1/circles/${circle_id}/posts`)).status).toBe(403);
    expect((await get(mentee, "/v1/mentorships")).body.items).toMatchObject([{ state: "active", you_asked: true, program_title: "Back to work", organizer: "Made-up Foundation", mentor_name: "Made-up mentor" }]);
    expect((await get(await w.visitor(), "/v1/mentorships")).body.items).toEqual([]);
    expect((await post(mentee, `/v1/mentorships/${asked.id}/end`)).status).toBe(204);
    expect((await post(mentor, `/v1/circles/${circle_id}/posts`, { text: "Still there?" })).status).toBe(403);
  });
});

describe("a check-in with a trusted person", () => {
  it("says only how far a message got", async () => {
    const [ana, bo] = [await w.visitor(), await w.visitor()];
    await agree(ana, "adult_safety_session");
    const contact = (await post(ana, "/v1/safety/contacts", { account_id: bo.principal })).body.id;
    expect((await get(bo, "/v1/safety/contacts")).body.items).toMatchObject([{ id: contact, yours: false }]);
    await post(bo, `/v1/safety/contacts/${contact}/answer`, { accept: true });
    const start = { contacts: [contact], minutes: 60, check_in_every_minutes: 15, share_position: false };
    // Nothing starts while nobody would notice a missed check-in.
    expect((await post(ana, "/v1/safety/sessions", start)).body.code).toBe("DEPENDENCY_UNAVAILABLE");
    await w.db.worker.asWorker((q) => q.rows("select hp.run_safety_work()"));
    const { id } = (await post(ana, "/v1/safety/sessions", start)).body;
    expect((await get(ana, "/v1/safety/session")).body.session).toMatchObject({ state: "active", watched: true, contacts: [{ message: "not_sent" }] });
    expect((await post(ana, `/v1/safety/sessions/${id}/check-in`)).status).toBe(200);
    expect((await get(ana, `/v1/safety/sessions/${id}/phones`)).status).toBe(403);
    expect((await post(bo, `/v1/safety/sessions/${id}/alert`)).status).toBe(403);
    expect((await post(ana, `/v1/safety/sessions/${id}/alert`)).status).toBe(202);
    expect((await get(ana, "/v1/safety/session")).body.session).toMatchObject({ state: "contacts_alerted", contacts: [{ message: "waiting" }] });
    // The contact's view needs her own phone's signature, not just her sign-in.
    expect((await get(bo, "/v1/safety/shared")).status).toBe(403);
    expect((await post(bo, `/v1/safety/shared/${id}/acknowledge`)).status).toBe(204);
    expect((await get(ana, "/v1/safety/session")).body.session.contacts[0].message).toBe("acknowledged");
    expect((await post(ana, `/v1/safety/sessions/${id}/end`, { all_right: true })).status).toBe(204);
    expect((await get(ana, "/v1/safety/session")).body.session).toBeNull();
  });
});

describe("the AI helper", () => {
  let id: string;
  const good = (changes: object = {}) => ({
    text: JSON.stringify({ summary: "This is a made-up listing that is open now.", known: [], unknown: [], next_steps: [], source_ids: [id], ...changes }),
    inputTokens: 500, outputTokens: 100,
  });
  const record = async (who: Visitor) =>
    (await w.db.admin.query("select * from hp.assistance_requests where principal_id = $1 order by created_at", [who.principal])).rows;
  const adult = async () => {
    const who = await w.visitor();
    const receipt = await agree(who, "adult_ai_selected");
    return { who, receipt };
  };
  const approve = async (who: Visitor, ask: object) => {
    const { body } = await post(who, "/v1/ai/previews", ask);
    return { ask, approval: body.approval as string };
  };

  beforeAll(async () => {
    const editor = await staff("editor");
    id = (await post(owner, `/v1/organizations/${org}/opportunities`, listing())).body.id;
    await post(owner, `/v1/opportunities/${id}/submit`, { expected_revision: 1 });
    await post(editor, `/v1/opportunities/${id}/publish`, { expected_revision: 1, reason: "Matches the source" });
  });
  beforeEach(() => {
    complete.mockReset().mockImplementation(async () => good());
    w.logs.length = 0;
  });

  it("shows the text first, sends exactly that, and answers with its source", async () => {
    const { who } = await adult();
    const ask = { purpose: "explain_opportunity", opportunity_id: id, question: "who_can_apply" };
    const preview = (await post(who, "/v1/ai/previews", ask)).body;
    expect(preview).toMatchObject({ state: "ready", provider: "Stand-in", provider_keeps: "Nothing. It is a test." });
    expect(complete).not.toHaveBeenCalled();
    const answer = await post(who, "/v1/ai/requests", { ask, approval: preview.approval });
    expect(answer.body).toMatchObject({ state: "answered", sources: [{ id }], written_by: "Stand-in, none" });
    const [sent] = complete.mock.calls[0]!;
    expect(sent.disclosed).toBe(preview.text);
    for (const secret of [who.principal, who.subject, who.authId, who.token]) expect(JSON.stringify(sent)).not.toContain(secret);
    expect(await record(who)).toMatchObject([{ state: "answered", input_tokens: 500, output_tokens: 100, cost_micros: "3000" }]);
  });

  it("keeps what she typed out of the database and the logs", async () => {
    const { who } = await adult();
    complete.mockResolvedValue({ text: JSON.stringify({ steps: [{ text: "Begin with zebrafinch reply", why: "You asked" }], activity_ids: [], unknown: [] }), inputTokens: 1, outputTokens: 1 });
    const body = await approve(who, { purpose: "plan_goal", goal: "Learn about quillwort plants" });
    expect((await post(who, "/v1/ai/requests", body)).body.state).toBe("answered");
    const { rows } = await w.db.admin.query("select table_name from information_schema.tables where table_schema = 'hp' and table_type = 'BASE TABLE'");
    for (const { table_name } of rows) {
      const { rows: hits } = await w.db.admin.query(`select 1 from hp.${table_name} t where t::text ~ 'quillwort|zebrafinch'`);
      expect(hits, table_name).toEqual([]);
    }
    expect(w.logs.join()).not.toMatch(/quillwort|zebrafinch/);
  });

  it("sends nothing without a confirmed age, an agreement, this exact approval, or for a repeat", async () => {
    const ask = { purpose: "plan_goal", goal: "Learn to swim" };
    for (const [age, code] of [["minor", "ASSURANCE_REQUIRED"], ["unknown", "ASSURANCE_REQUIRED"], ["adult", "CONSENT_REQUIRED"]] as const) {
      const who = await w.visitor(age);
      expect((await post(who, "/v1/ai/requests", await approve(who, ask))).body.code).toBe(code);
    }
    const { who, receipt } = await adult();
    const body = await approve(who, ask);
    expect((await post(who, "/v1/ai/requests", { ...body, ask: { ...ask, goal: "Learn to dive" } })).body.code).toBe("CONFLICT");
    expect((await post(who, "/v1/ai/requests", { ...body, ask: { ...ask, contains_child_data: false } })).status).toBe(400);
    await post(who, `/v1/consents/${receipt}/withdraw`);
    expect((await post(who, "/v1/ai/requests", body)).body.code).toBe("CONSENT_REQUIRED");
    expect(complete).not.toHaveBeenCalled();

    const again = await adult();
    const key = "the-same-request-twice";
    const same = await approve(again.who, ask);
    await post(again.who, "/v1/ai/requests", same, key);
    expect((await post(again.who, "/v1/ai/requests", same, key)).body.code).toBe("CONFLICT");
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("puts help first, and refuses to plan for a child or carry private details", async () => {
    const { who } = await adult();
    for (const [goal, state] of [["I want to end my life", "help_first"], ["Help my daughter with maths", "about_someone_else"], ["Mail x@y.example weekly", "private_details"]]) {
      const ask = { purpose: "plan_goal", goal };
      expect((await post(who, "/v1/ai/previews", ask)).body).toEqual({ state });
      expect((await post(who, "/v1/ai/requests", { ask, approval: "a".repeat(64) })).body).toEqual({ state });
    }
    expect(complete).not.toHaveBeenCalled();
    expect(await record(who)).toEqual([]);
  });

  it("shows nothing when the answer breaks a rule, the supplier fails, or she changed her mind meanwhile", async () => {
    const { who, receipt } = await adult();
    const ask = { purpose: "explain_opportunity", opportunity_id: id, question: "what_it_costs" };
    const body = await approve(who, ask);
    complete.mockResolvedValueOnce(good({ next_steps: ["Register at www.evil.example"] }));
    expect((await post(who, "/v1/ai/requests", body)).body).toEqual({ state: "not_shown" });
    complete.mockRejectedValueOnce(new Error("secret supplier detail"));
    expect((await post(who, "/v1/ai/requests", body)).body.code).toBe("DEPENDENCY_UNAVAILABLE");
    expect(w.logs.join()).not.toContain("secret supplier detail");
    complete.mockImplementationOnce(async () => {
      await post(who, `/v1/consents/${receipt}/withdraw`);
      return good();
    });
    expect((await post(who, "/v1/ai/requests", body)).body.code).toBe("CONSENT_REQUIRED");
    const [refused, failed] = await record(who);
    expect(refused).toMatchObject({ state: "refused", outcome_code: "contact_details" });
    expect(failed.cost_micros).toBe(failed.reserved_micros);
  });

  it("stops at the budget, before anything is sent", async () => {
    const { who } = await adult();
    const body = await approve(who, { purpose: "plan_goal", goal: "Learn to swim" });
    await operate("select hp.set_assistance_budget(1)");
    expect((await post(who, "/v1/ai/requests", body)).body.code).toBe("RATE_LIMITED");
    await operate("select hp.set_assistance_budget(100000000)");
    expect(complete).not.toHaveBeenCalled();
  });
});

describe("a plan", () => {
  it("shows limits, and lets someone accept a paid seat without the payer seeing her", async () => {
    const [payer, friend] = [await w.visitor(), await w.visitor()];
    expect((await get(friend, "/v1/plan")).body).toMatchObject({ plan: "free", always_included: expect.arrayContaining(["export", "deletion", "official_help"]) });
    await w.db.privileged.asBilling((q) => q.rows("select hp.record_payment($1, 'family_seat', 'invoice', 'made-up-reference', now() + interval '30 days')", [payer.principal]));
    const { paid_by_you } = (await get(payer, "/v1/plan")).body;
    const free = paid_by_you.find((s: { in_use: boolean }) => !s.in_use);
    expect((await post(payer, `/v1/plan/seats/${free.id}/offer`, { account_id: friend.principal })).status).toBe(204);
    expect((await get(friend, "/v1/plan")).body.offers).toMatchObject([{ id: free.id }]);
    expect((await get(payer, "/v1/plan")).body.paid_by_you).toMatchObject([{ in_use: false, offered: true }]);
    expect((await post(friend, `/v1/plan/seats/${free.id}/answer`, { accept: true })).status).toBe(204);
    expect((await get(friend, "/v1/plan")).body).toMatchObject({ plan: "family_seat", seat_id: free.id });
    expect(JSON.stringify((await get(payer, "/v1/plan")).body)).not.toContain(friend.principal);
  });
});

describe("the operations page", () => {
  it("shows counts and switches to the person on duty, who can stop a feature and start nothing", async () => {
    const duty = await staff("operations");
    expect((await get(mo, "/v1/operations")).status).toBe(403);
    expect((await get(await oneStep(duty), "/v1/operations")).body.code).toBe("SECOND_STEP_REQUIRED");
    const before = (await get(duty, "/v1/operations")).body;
    expect(before).toMatchObject({ moderation: { staffed: true }, connected: { backup_storage: false, ai_supplier: "Stand-in" } });
    expect(before.switches).toContainEqual({ name: "adult_community", on: true, gate: "test" });
    expect(JSON.stringify(before)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
    expect((await post(duty, "/v1/operations/stop", { feature: "circles", reason: "because" })).status).toBe(400);
    expect((await post(mo, "/v1/operations/stop", { feature: "circles", reason: "incident" })).status).toBe(403);
    expect((await post(duty, "/v1/operations/stop", { feature: "circles", reason: "incident" })).status).toBe(204);
    expect((await get(duty, "/v1/operations")).body.moderation.staffed).toBe(false);
    await operate("select hp.set_moderation_cover(now() - interval '1 minute', now() + interval '7 days')");
  });
});

describe("with every switch off", () => {
  it("starts nothing new, and leaving, blocking and ending still answer", async () => {
    const off = await startWorld({ real_personal_vault: { enabled: true, gate: "test" } }, undefined, assistant);
    try {
      const { token } = await off.visitor();
      const any = "00000000-0000-4000-8000-000000000001";
      const closed: ["GET" | "POST" | "PUT", string, object?][] = [
        ["GET", "/v1/circles"], ["POST", `/v1/circles/${any}/join`, { name: "Name" }], ["POST", `/v1/circles/${any}/posts`, { text: "x" }],
        ["GET", "/v1/mentor-programs"], ["POST", `/v1/mentors/${any}/requests`, { name: "Name" }], ["POST", "/v1/safety/contacts", { account_id: any }],
        ["PUT", `/v1/safety/sessions/${any}/notes`, { notes: {} }], ["POST", `/v1/plan/seats/${any}/offer`, { account_id: any }],
        ["POST", "/v1/ai/previews", { purpose: "plan_goal", goal: "Learn to swim" }], ["POST", "/v1/ai/requests", { ask: { purpose: "plan_goal", goal: "Learn to swim" }, approval: "a".repeat(64) }],
      ];
      for (const [method, url, body] of closed) expect((await off.call(method, url, { token, body })).body.code, url).toBe("FEATURE_DISABLED");
      for (const url of ["/v1/blocks", "/v1/reports", "/v1/moderation/decisions", "/v1/safety/session", "/v1/plan", "/v1/privacy/export"]) {
        expect((await off.call("GET", url, { token })).status, url).toBe(200);
      }
      for (const url of [`/v1/circles/${any}/leave`, `/v1/members/${any}/unblock`, `/v1/mentorships/${any}/end`, `/v1/safety/sessions/${any}/end`]) {
        const { body } = await off.call("POST", url, { token, ...(url.includes("safety") ? { body: { all_right: true } } : {}) });
        expect(body?.code, url).not.toBe("FEATURE_DISABLED");
      }
      expect(complete).not.toHaveBeenCalledWith(expect.objectContaining({ disclosed: expect.stringContaining("swim") }));
    } finally {
      await off.stop();
    }
  });
});
