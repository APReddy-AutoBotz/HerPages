import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newFamily, newOrganization, newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson } from "../testing/local-postgres.js";

// The journeys with real phones, keys and files are in services/api. These are the rules
// only the database can show.
let db: LocalPostgres;
beforeAll(async () => {
  db = await startLocalPostgres();
  await publishNotices(db);
});
afterAll(() => db?.stop());

const codeOf = (work: Promise<unknown>) => work.then(() => "none", (error: { code?: string }) => error.code);
const as = (p: TestPerson, sql: string, args: unknown[] = [], device?: string) => db.api.asUser(p.principal, (q) => q.rows(sql, args), device);
const key = () => randomUUID().replaceAll("-", "").padEnd(43, "k");

async function phone(p: TestPerson, state = "active") {
  const { rows } = await db.admin.query(
    "insert into hp.devices (principal_id, public_key, signing_key, enrollment_state) values ($1, $2, $3, $4) returning device_id", [p.principal, key(), key(), state]);
  return rows[0].device_id as string;
}
async function vaultFor(owner: TestPerson, subject = owner.subject) {
  const id = randomUUID();
  const device = await phone(owner);
  await db.admin.query("insert into hp.vaults (vault_id, owner_principal_id, subject_id, recovery_key) values ($1, $2, $3, $4)", [id, owner.principal, subject, key()]);
  await db.admin.query("insert into hp.vault_grants (vault_id, recipient_device_id, epoch, wrapped_key) values ($1, $2, 1, $3)", [id, device, key()]);
  return { id, device };
}

describe("vault records", () => {
  it("show a sealed key only to the phone it was sealed for", async () => {
    const p = await newPerson(db);
    const { id, device } = await vaultFor(p);
    const other = await phone(p);
    const look = (d?: string) => as(p, "select wrapped_key from hp.vault_grants where vault_id = $1", [id], d);
    expect(await look(device)).toHaveLength(1);
    expect(await look(other)).toHaveLength(0);
    expect(await look()).toHaveLength(0);
    await db.admin.query("update hp.devices set enrollment_state = 'revoked', revoked_at = now() where device_id = $1", [device]);
    expect(await look(device)).toHaveLength(0);
  });

  it("cannot be read by naming someone else's phone", async () => {
    const mine = await vaultFor(await newPerson(db));
    const stranger = await newPerson(db);
    expect(await as(stranger, "select 1 from hp.vault_grants", [], mine.device)).toHaveLength(0);
    expect(await as(stranger, "select vault_id from hp.vaults", [], mine.device)).toHaveLength(0);
    expect(await codeOf(as(stranger, "select * from hp.readable_objects($1, $2)", [mine.id, randomUUID()], mine.device))).toBe("FORBIDDEN");
  });

  it("never let the account read the recovery key, storage addresses or proofs directly", async () => {
    const p = await newPerson(db);
    for (const sql of ["select recovery_key from hp.vaults", "select signing_key from hp.devices", "select * from hp.vault_objects",
      "select * from hp.storage_erasures", "select * from hp.used_proofs", "select evidence_ref from hp.transitions"]) {
      await expect(as(p, sql), sql).rejects.toThrow();
    }
  });

  it("limit how many phones one account can add, and keep later phones waiting", async () => {
    const p = await newPerson(db);
    const add = () => as(p, "select enrollment_state from hp.enroll_device($1, $2)", [key(), key()]);
    expect(await add()).toEqual([{ enrollment_state: "active" }]);
    for (let i = 0; i < 9; i++) expect(await add()).toEqual([{ enrollment_state: "pending" }]);
    expect(await codeOf(add())).toBe("RATE_LIMITED");
  });

  it("trust a new phone at once only while there is no backup it could reach", async () => {
    const p = await newPerson(db);
    const add = async () => (await as(p, "select enrollment_state as s from hp.enroll_device($1, $2)", [key(), key()]) as { s: string }[])[0]!.s;
    const { id } = await vaultFor(p);
    await db.admin.query("update hp.devices set enrollment_state = 'revoked', revoked_at = now() where principal_id = $1", [p.principal]);
    // Her only phone is gone, but there is a backup: the words or an approval are needed.
    expect(await add()).toBe("pending");
    await db.admin.query("update hp.vaults set status = 'deleting' where vault_id = $1", [id]);
    expect(await add()).toBe("active");
    expect(await add()).toBe("pending");
  });

  it("follow the number of times she made new words, and never go back", async () => {
    const p = await newPerson(db);
    const { id, device } = await vaultFor(p);
    const rotate = (epoch: number, k = key()) => as(p, "select key_epoch from hp.rotate_vault($1, $2, $3)", [id, epoch, k], device);
    expect(await rotate(4)).toEqual([{ key_epoch: 4 }]);
    for (const old of [4, 3, 1]) expect(await codeOf(rotate(old)), String(old)).toBe("CONFLICT");
    expect(await codeOf(rotate(5000))).toBe("VALIDATION_ERROR");
    // Every other phone has to be approved again after new words.
    const { rows } = await db.admin.query("select status, epoch from hp.vault_grants where vault_id = $1 order by epoch", [id]);
    expect(rows).toEqual([{ status: "revoked", epoch: 1 }, { status: "active", epoch: 4 }]);
  });
});

describe("a guardian leaving while a child turns 18 (TST-020)", () => {
  it("does not erase the history before the handover is settled", async () => {
    const { guardian, child } = await newFamily(db);
    const { id } = await vaultFor(guardian, child);
    await db.admin.query("update hp.policy_subjects set next_transition_at = now() - interval '1 day' where id = $1", [child]);
    await db.worker.asWorker((q) => q.rows("select hp.begin_due_transitions()"));
    expect(await codeOf(as(guardian, "select hp.request_deletion('vault_backup', $1)", [id]))).toBe("FORBIDDEN");
    const [job] = await as(guardian, "select request_id from hp.request_deletion('account', $1)", [guardian.principal]) as { request_id: string }[];
    const process = () => db.worker.asWorker((q) => q.one<{ s: string }>("select hp.process_deletion($1) as s", [job!.request_id])).then((r) => r.s);
    expect(await process()).toBe("held");
    expect((await db.admin.query("select 1 from hp.vaults where vault_id = $1", [id])).rowCount).toBe(1);
  });

  it("cannot be confirmed as their own child", async () => {
    const { guardian, child } = await newFamily(db);
    await db.admin.query("update hp.policy_subjects set next_transition_at = now() - interval '1 day' where id = $1", [child]);
    await db.worker.asWorker((q) => q.rows("select hp.begin_due_transitions()"));
    expect(await codeOf(db.privileged.asAssuranceAdapter((q) =>
      q.rows("select hp.confirm_independent_adult($1, $2, 'synthetic-reference')", [child, guardian.principal])))).toBe("FORBIDDEN");
  });
});

describe("help from someone trusted (TST-022)", () => {
  async function application() {
    const org = await newOrganization(db);
    const { id: program } = await db.api.asUser(org.owner.principal, (q) => q.one<{ id: string }>(
      "select id from hp.save_program($1, null, $2)", [org.id, { title: "Made-up grant", allowed_fields: ["statement"] }]));
    await as(org.owner, "select hp.set_program_state($1, 'open')", [program]);
    const p = await newPerson(db);
    await as(p, "select hp.record_consent($1, 'program_application', $2, $3, $4)", [p.subject, NOTICE, p.assurance, program]);
    const { id } = await db.api.asUser(p.principal, (q) => q.one<{ id: string }>(
      "select hp.submit_application($1, $2, $3) as id", [program, p.subject, { statement: Buffer.alloc(40, 7).toString("base64") }]));
    return { p, id };
  }

  it("shows how one application is going, until either person ends it", async () => {
    const { p, id } = await application();
    const helper = await newPerson(db);
    const { d } = await db.api.asUser(p.principal, (q) => q.one<{ d: string }>("select hp.invite_delegate($1, 'application_progress', $2, 30) as d", [helper.principal, id]));
    const progress = (who = helper) => as(who, "select application_state from hp.delegated_progress()");
    expect(await progress()).toHaveLength(0);
    expect(await codeOf(as(p, "select hp.answer_delegation($1, true)", [d]))).toBe("CONFLICT");
    await as(helper, "select hp.answer_delegation($1, true)", [d]);
    expect(await progress()).toEqual([{ application_state: "submitted" }]);
    // Progress only: not the application and not its answers.
    expect(await as(helper, "select id from hp.applications")).toHaveLength(0);
    expect(await progress(await newPerson(db))).toHaveLength(0);
    await db.admin.query("update hp.delegations set created_at = now() - interval '2 days', expires_at = now() - interval '1 day' where id = $1", [d]);
    expect(await progress()).toHaveLength(0);
    await db.admin.query("update hp.delegations set expires_at = now() + interval '1 day' where id = $1", [d]);
    expect(await progress()).toHaveLength(1);
    await as(p, "select hp.answer_delegation($1, false)", [d]);
    expect(await progress()).toHaveLength(0);
  });

  it("is never given to a minor or an unknown account, and does not say which it was", async () => {
    const { p, id } = await application();
    const invite = (who: string) => codeOf(as(p, "select hp.invite_delegate($1, 'application_progress', $2, 30)", [who, id]));
    expect(await invite((await newPerson(db, "minor")).principal)).toBe("VALIDATION_ERROR");
    expect(await invite((await newPerson(db, "unknown")).principal)).toBe("VALIDATION_ERROR");
    expect(await invite(randomUUID())).toBe("VALIDATION_ERROR");
    const stranger = await newPerson(db);
    expect(await codeOf(as(stranger, "select hp.invite_delegate($1, 'application_progress', $2, 30)", [p.principal, id]))).toBe("FORBIDDEN");
  });
});
