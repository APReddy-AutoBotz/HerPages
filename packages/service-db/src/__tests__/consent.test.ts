import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  newFamily, newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres, type TestPerson,
} from "../testing/local-postgres.js";

let db: LocalPostgres;
beforeAll(async () => {
  db = await startLocalPostgres();
});
afterAll(() => db?.stop());

function consent(who: TestPerson, subject: string, purpose: string, assurance: string, notice = NOTICE) {
  return db.api.asUser(who.principal, (q) =>
    q.one<{ id: string; state: string }>("select * from hp.record_consent($1, $2, $3, $4)", [subject, purpose, notice, assurance]));
}
const withdraw = (who: TestPerson, id: string) =>
  db.api.asUser(who.principal, (q) => q.one<{ state: string }>("select * from hp.withdraw_consent($1)", [id]));
const holds = (who: TestPerson, subject: string, purpose: string) =>
  db.api.asUser(who.principal, (q) => q.one<{ yes: boolean }>("select hp.has_consent($1, $2) as yes", [subject, purpose]));

describe("consent", () => {
  it("cannot be recorded before a reviewed notice exists", async () => {
    const a = await newPerson(db);
    await expect(consent(a, a.subject, "service_account", a.assurance)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await publishNotices(db);
    expect((await consent(a, a.subject, "service_account", a.assurance)).state).toBe("active");
  });

  it("needs an assured adult, and evidence the client cannot make up", async () => {
    const unknown = await newPerson(db, "unknown");
    const teen = await newPerson(db, "minor");
    const adult = await newPerson(db);
    for (const who of [unknown, teen]) {
      await expect(consent(who, who.subject, "adult_community", who.assurance)).rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
    }
    await expect(consent(adult, adult.subject, "adult_community", "invented-reference")).rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
  });

  it("cannot be given on behalf of another adult", async () => {
    const [a, b] = [await newPerson(db), await newPerson(db)];
    await expect(consent(a, b.subject, "service_account", a.assurance)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(consent(a, randomUUID(), "service_account", a.assurance)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("is one receipt when sent twice, and a new receipt when the wording changes", async () => {
    const a = await newPerson(db);
    const first = await consent(a, a.subject, "encrypted_backup", a.assurance);
    expect((await consent(a, a.subject, "encrypted_backup", a.assurance)).id).toBe(first.id);
    await db.admin.query(`update hp.notices set is_current = false where purpose = 'encrypted_backup';`);
    await db.admin.query(`insert into hp.notices values ('encrypted_backup', 'test-2', repeat('b', 64), true, 'synthetic test')`);
    await expect(consent(a, a.subject, "encrypted_backup", a.assurance)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const second = await consent(a, a.subject, "encrypted_backup", a.assurance, "test-2");
    const all = await db.api.asUser(a.principal, (q) => q.rows("select id, state from hp.consents order by granted_at"));
    expect(all).toEqual([{ id: first.id, state: "superseded" }, { id: second.id, state: "active" }]);
  });

  it("stops at once when withdrawn, keeps the receipt and queues one event", async () => {
    const a = await newPerson(db);
    const c = await consent(a, a.subject, "adult_ai_selected", a.assurance);
    expect(await holds(a, a.subject, "adult_ai_selected")).toEqual({ yes: true });
    expect((await withdraw(a, c.id)).state).toBe("withdrawn");
    expect((await withdraw(a, c.id)).state).toBe("withdrawn");
    expect(await holds(a, a.subject, "adult_ai_selected")).toEqual({ yes: false });
    const { rows } = await db.admin.query("select event_type from hp.outbox_events where resource_ref = $1", [`consent:${c.id}`]);
    expect(rows).toEqual([{ event_type: "consent.withdrawn" }]);
    const receipts = await db.api.asUser(a.principal, (q) => q.rows("select id from hp.consents where id = $1", [c.id]));
    expect(receipts).toHaveLength(1);
  });

  it("cannot be withdrawn or read by a stranger", async () => {
    const [a, stranger] = [await newPerson(db), await newPerson(db)];
    const c = await consent(a, a.subject, "service_account", a.assurance);
    await expect(withdraw(stranger, c.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await db.api.asUser(stranger.principal, (q) => q.rows("select id from hp.consents where id = $1", [c.id]))).toEqual([]);
  });

  it("cannot be rewritten or erased, even by an administrator of the database", async () => {
    const a = await newPerson(db);
    const c = await consent(a, a.subject, "service_account", a.assurance);
    await expect(db.admin.query("delete from hp.consents where id = $1", [c.id])).rejects.toThrow(/append-only/);
    await expect(db.admin.query("update hp.consents set purpose = 'adult_community' where id = $1", [c.id])).rejects.toThrow(/append-only/);
    await withdraw(a, c.id);
    await expect(db.admin.query("update hp.consents set state = 'active', withdrawn_at = null where id = $1", [c.id])).rejects.toThrow(/append-only/);
  });
});

describe("guardians", () => {
  it("have no authority until both people are assured and the relationship is verified", async () => {
    const guardian = await newPerson(db);
    const { id: rel } = await db.api.asUser(guardian.principal, (q) => q.one<{ id: string }>("select hp.propose_guardianship() as id"));
    const { subject_id: child } = await db.api.asUser(guardian.principal, (q) =>
      q.one<{ subject_id: string }>("select subject_id from hp.relationships where id = $1", [rel]));
    await expect(consent(guardian, child, "child_history", guardian.assurance)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(db.privileged.asAssuranceAdapter((q) =>
      q.rows("select hp.verify_guardianship($1, true, 'synthetic-ref')", [rel]))).rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
    // They cannot call the verification themselves either.
    await expect(db.api.asUser(guardian.principal, (q) =>
      q.rows("select hp.verify_guardianship($1, true, 'synthetic-ref')", [rel]))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("cannot be someone whose own age is unknown", async () => {
    const unknown = await newPerson(db, "unknown");
    await expect(db.api.asUser(unknown.principal, (q) => q.rows("select hp.propose_guardianship()")))
      .rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
  });

  it("can consent for the child, but never to adult features or cloud AI", async () => {
    const { guardian, child, evidence } = await newFamily(db);
    expect((await consent(guardian, child, "child_history", evidence)).state).toBe("active");
    for (const purpose of ["adult_ai_selected", "adult_community", "adult_safety_session", "service_account"]) {
      await expect(consent(guardian, child, purpose, evidence)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("do not reach another family's child", async () => {
    const [one, two] = [await newFamily(db), await newFamily(db)];
    await expect(consent(one.guardian, two.child, "child_history", one.evidence)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await db.api.asUser(one.guardian.principal, (q) =>
      q.rows("select id from hp.policy_subjects where id = $1", [two.child]))).toEqual([]);
    await expect(db.api.asUser(one.guardian.principal, (q) =>
      q.rows("select hp.suspend_relationship($1)", [two.relationship]))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("lose consent and access the moment the relationship is disputed", async () => {
    const { guardian, child, relationship, evidence } = await newFamily(db);
    await consent(guardian, child, "child_history", evidence);
    await db.api.asUser(guardian.principal, (q) => q.rows("select hp.suspend_relationship($1)", [relationship]));
    expect(await holds(guardian, child, "child_history")).toEqual({ yes: false });
    await expect(consent(guardian, child, "child_history", evidence)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("lose authority when the child is assured as an adult", async () => {
    const { guardian, child, relationship, evidence } = await newFamily(db);
    await consent(guardian, child, "child_history", evidence);
    await db.privileged.asAssuranceAdapter((q) => q.rows("select hp.record_age_assurance($1, 'adult', 'synthetic-adult')", [child]));
    expect(await holds(guardian, child, "child_history")).toEqual({ yes: false });
    const { rows } = await db.admin.query("select state from hp.relationships where id = $1", [relationship]);
    expect(rows).toEqual([{ state: "suspended" }]);
  });

  it("lose authority when their own age is disputed", async () => {
    const { guardian, child, evidence } = await newFamily(db);
    await consent(guardian, child, "child_history", evidence);
    await db.privileged.asAssuranceAdapter((q) =>
      q.rows("select hp.record_age_assurance($1, 'disputed', 'synthetic-dispute')", [guardian.subject]));
    expect(await holds(guardian, child, "child_history")).toEqual({ yes: false });
    await expect(consent(guardian, child, "child_history", evidence)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
