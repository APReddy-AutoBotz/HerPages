import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeStaff, newPerson, startLocalPostgres, type LocalPostgres, type TestPerson } from "../testing/local-postgres.js";

let db: LocalPostgres;
let duty: TestPerson;
beforeAll(async () => {
  db = await startLocalPostgres();
  duty = await newPerson(db);
  await makeStaff(db, duty, "operations");
});
afterAll(() => db?.stop());
const as = (who: TestPerson, sql: string, values: unknown[] = []) => db.api.asUser(who.principal, (q) => q.rows<Record<string, any>>(sql, values));

describe("the operations page", () => {
  it("is for the person on duty, holds counts only, and every look is recorded", async () => {
    for (const role of ["editor", "org_verifier", "moderator", "privacy"]) {
      const other = await newPerson(db);
      await makeStaff(db, other, role);
      await expect(as(other, "select hp.operations_overview()")).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(as(other, "select hp.stop_for_safety('circles', 'incident')")).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    const [{ o }] = await as(duty, "select hp.operations_overview() as o") as [{ o: object }];
    // Not one identifier in it, whatever is added to it later.
    expect(JSON.stringify(o)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
    const { rows } = await db.admin.query("select count(*)::int as n from hp.audit_events where action_code = 'operations.viewed' and actor_ref = $1", [duty.principal]);
    expect(rows[0].n).toBe(1);
  });

  it("shows nothing when the look cannot be recorded", async () => {
    await db.admin.query("alter table hp.audit_events add constraint broken check (action_code <> 'operations.viewed') not valid");
    await expect(as(duty, "select hp.operations_overview()")).rejects.toBeTruthy();
    await db.admin.query("alter table hp.audit_events drop constraint broken");
    await as(duty, "select hp.operations_overview()");
  });

  it("can stop circles and the AI helper, now and for planned periods, and cannot start them", async () => {
    await db.privileged.asOperator((q) => q.rows("select hp.set_moderation_cover(now() - interval '1 minute', now() + interval '1 day'), hp.set_moderation_cover(now() + interval '1 day', now() + interval '2 days'), hp.set_assistance_budget(5000000)"));
    for (const _ of [1, 2]) await makeStaff(db, await newPerson(db), "moderator");
    const look = async () => ((await as(duty, "select hp.operations_overview() as o"))[0]!).o;
    expect(await look()).toMatchObject({ moderation: { staffed: true }, assistance: { budget_micros: 5000000 } });
    await expect(as(duty, "select hp.stop_for_safety('everything', 'incident')")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(as(duty, "select hp.stop_for_safety('circles', 'Ana wrote something')")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await as(duty, "select hp.stop_for_safety('circles', 'incident')");
    await as(duty, "select hp.stop_for_safety('assistance', 'supplier_change')");
    expect(await look()).toMatchObject({ moderation: { staffed: false, cover_ends_at: null }, assistance: { budget_micros: 0 } });
    expect((await db.admin.query("select 1 from hp.moderation_cover where ends_at > now()")).rowCount).toBe(0);
    for (const start of ["hp.set_moderation_cover(now(), now() + interval '1 day')", "hp.set_assistance_budget(1)", `hp.grant_staff_role('${duty.principal}', 'moderator', 1)`]) {
      await expect(as(duty, `select ${start}`)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("cannot lock an account; the owner can, and it takes effect on a sign-in that is still valid", async () => {
    const person = await newPerson(db);
    const mine = () => as(person, "select id from hp.principals");
    const owner = (sql: string) => db.privileged.asOperator((q) => q.rows(sql, [person.principal]));
    expect(await mine()).toHaveLength(1);
    await expect(as(duty, `select hp.lock_account('${person.principal}', 'incident')`)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(as(duty, "select hp.sign_everyone_out()")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(owner("select hp.lock_account($1, 'Her name')")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await owner("select hp.lock_account($1, 'stolen_account')");
    expect(await mine()).toHaveLength(0);
    await expect(owner("select hp.lock_account($1, 'stolen_account')")).rejects.toMatchObject({ code: "CONFLICT" });
    await owner("select hp.unlock_account($1)");
    expect(await mine()).toHaveLength(1);
    // Sign-ins from before the lock stay useless afterwards.
    const { rows } = await db.admin.query("select tokens_valid_after > now() - interval '1 minute' as fresh from hp.principals where id = $1", [person.principal]);
    expect(rows[0].fresh).toBe(true);
  });
});
