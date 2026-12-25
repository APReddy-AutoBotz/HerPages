import { randomUUID } from "node:crypto";
import {
  newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson,
} from "@herpages/service-db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { supabaseDirectory } from "../supabase-directory.js";
import { NOTIFICATION, Worker, type WorkerServices } from "../worker.js";

let db: LocalPostgres;
let services: WorkerServices & { signIns: { remove: ReturnType<typeof vi.fn<(id: string) => Promise<void>>> } };
const sent: { token: string; message: object }[] = [];
const lines: object[] = [];
const transport = { send: vi.fn(async (token: string, message: object) => void sent.push({ token, message })) };

beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
});
afterAll(() => db?.stop());
beforeEach(() => {
  sent.length = 0;
  lines.length = 0;
  services = {
    db: db.worker,
    signIns: { remove: vi.fn(async () => undefined) },
    push: { transport, openToken: (sealed) => sealed.toString("utf8").trim() },
    log: (line) => void lines.push(line),
  };
});

const askToDelete = (p: TestPerson) =>
  db.api.asUser(p.principal, (q) => q.one<{ request_id: string }>("select request_id from hp.request_deletion('account', $1)", [p.principal]));
const statusOf = async (id: string) =>
  (await db.admin.query("select status from hp.deletion_jobs where request_id = $1", [id])).rows[0].status;
const skipWaiting = () => db.admin.query("update hp.outbox_events set next_attempt_at = now() where state = 'pending'");

async function withPhone(p: TestPerson) {
  const { rows } = await db.admin.query(
    "insert into hp.devices (principal_id, public_key, enrollment_state) values ($1, repeat('k', 44), 'active') returning device_id", [p.principal]);
  await db.api.asUser(p.principal, (q) => q.rows("select hp.register_push_token($1, $2)", [rows[0].device_id, Buffer.from(`token-of-${p.principal}`.padEnd(60))]));
}

describe("deleting an account", () => {
  it("removes the sign-in and then the records, once", async () => {
    const p = await newPerson(db);
    const { request_id } = await askToDelete(p);
    await new Worker(services).runOnce();
    expect(services.signIns.remove).toHaveBeenCalledExactlyOnceWith(p.authId);
    expect(await statusOf(request_id)).toBe("completed");
    await new Worker(services).runOnce();
    expect(services.signIns.remove).toHaveBeenCalledTimes(1);
  });

  it("keeps trying while the sign-in provider is down, and never reports it as done", async () => {
    const p = await newPerson(db);
    const { request_id } = await askToDelete(p);
    services.signIns.remove.mockRejectedValue(new Error("down"));
    const worker = new Worker(services);
    for (let i = 0; i < 12; i++) {
      await worker.runOnce();
      await skipWaiting();
    }
    expect(await statusOf(request_id)).toBe("accepted");
    expect(lines).toContainEqual(expect.objectContaining({ event: "job_failed", code: "SIGN_IN_PROVIDER", state: "pending" }));
    services.signIns.remove.mockResolvedValue(undefined);
    await skipWaiting();
    await worker.runOnce();
    expect(await statusOf(request_id)).toBe("completed");
  });

  it("does not touch the sign-in while a legal hold applies", async () => {
    const p = await newPerson(db);
    const { h } = await db.privileged.asOperator((q) => q.one<{ h: string }>("select hp.place_hold($1, 'court_order') as h", [`principal:${p.principal}`]));
    const { request_id } = await askToDelete(p);
    const worker = new Worker(services);
    await worker.runOnce();
    expect(services.signIns.remove).not.toHaveBeenCalled();
    expect(await statusOf(request_id)).toBe("held");
    await db.privileged.asOperator((q) => q.rows("select hp.release_hold($1)", [h]));
    await worker.runOnce();
    expect(await statusOf(request_id)).toBe("completed");
  });

  it("finishes when an earlier worker crashed after removing the sign-in", async () => {
    const p = await newPerson(db);
    const { request_id } = await askToDelete(p);
    await db.worker.asWorker((q) => q.rows("select * from hp.claim_events(20, 60)")); // the crashed worker
    await db.admin.query("update hp.outbox_events set lease_until = now() - interval '1 second' where state = 'leased'");
    await new Worker(services).runOnce();
    expect(await statusOf(request_id)).toBe("completed");
  });
});

describe("notifications", () => {
  const queue = (p: TestPerson, consent: string | null = null) =>
    db.admin.query("select hp.notify($1, 'account', $2, $3)", [p.principal, consent, randomUUID()]);

  it("say the same generic sentence every time", async () => {
    const p = await newPerson(db);
    await withPhone(p);
    await queue(p);
    await new Worker(services).runOnce();
    expect(sent).toEqual([{ token: `token-of-${p.principal}`, message: NOTIFICATION }]);
  });

  it("are not sent once consent was withdrawn, even if already queued", async () => {
    const p = await newPerson(db);
    await withPhone(p);
    const c = await db.api.asUser(p.principal, (q) => q.one<{ id: string }>(
      "select id from hp.record_consent($1, 'service_account', $2, $3)", [p.subject, NOTICE, p.assurance]));
    await queue(p, c.id);
    await db.api.asUser(p.principal, (q) => q.rows("select hp.withdraw_consent($1)", [c.id]));
    await new Worker(services).runOnce();
    expect(sent).toEqual([]);
  });

  it("are not repeated when the push service fails after taking one", async () => {
    const p = await newPerson(db);
    await withPhone(p);
    await queue(p);
    transport.send.mockImplementationOnce(async (token, message) => {
      sent.push({ token, message });
      throw new Error("connection lost after sending");
    });
    await new Worker(services).runOnce();
    await new Worker(services).runOnce();
    expect(sent).toHaveLength(1);
    const { rows } = await db.admin.query("select state from hp.notifications where principal_id = $1", [p.principal]);
    expect(rows).toEqual([{ state: "failed" }]);
  });

  it("stay queued, not falsely sent, when no push service is set up", async () => {
    const p = await newPerson(db);
    await withPhone(p);
    await queue(p);
    await new Worker({ ...services, push: null }).runOnce();
    const { rows } = await db.admin.query("select state from hp.notifications where principal_id = $1", [p.principal]);
    expect(rows).toEqual([{ state: "queued" }]);
  });
});

describe("the worker's log", () => {
  it("names no person or record", async () => {
    const p = await newPerson(db);
    const { request_id } = await askToDelete(p);
    services.signIns.remove.mockRejectedValue(new Error(`user ${p.authId} not reachable`));
    await new Worker(services).runOnce();
    const text = JSON.stringify(lines);
    expect(lines.length).toBeGreaterThan(0);
    for (const id of [p.authId, p.principal, p.subject, request_id]) expect(text).not.toContain(id);
  });
});

describe("the sign-in provider", () => {
  it.each([[200, true], [404, true], [401, false], [500, false]])("treats status %i as done: %s", async (status, done) => {
    const request = vi.fn(async () => new Response(null, { status }));
    const result = supabaseDirectory("https://project.example/", "secret", request as typeof fetch).remove("an-id");
    if (done) await expect(result).resolves.toBeUndefined();
    else await expect(result).rejects.toThrow();
    expect(request).toHaveBeenCalledWith("https://project.example/auth/v1/admin/users/an-id", expect.objectContaining({ method: "DELETE" }));
  });
});
