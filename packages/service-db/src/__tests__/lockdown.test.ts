import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { newPerson, startLocalPostgres, type LocalPostgres } from "../testing/local-postgres.js";

let db: LocalPostgres;
beforeAll(async () => {
  db = await startLocalPostgres();
});
afterAll(() => db?.stop());

const denied = { code: "FORBIDDEN" };

describe("the database is closed unless something was opened on purpose", () => {
  it("turns on row-level security for every table", async () => {
    const { rows } = await db.admin.query(
      `select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'hp' and c.relkind = 'r' and not c.relrowsecurity`,
    );
    expect(rows).toEqual([]);
  });

  it("gives no API or worker role a direct write on any table", async () => {
    const { rows } = await db.admin.query(
      `select r.rolname, c.relname, p.priv from pg_class c join pg_namespace n on n.oid = c.relnamespace,
         pg_roles r, unnest(array['INSERT','UPDATE','DELETE','TRUNCATE','TRIGGER','REFERENCES']) p(priv)
       where n.nspname = 'hp' and c.relkind = 'r' and r.rolname like 'hp\\_%'
         and has_table_privilege(r.oid, c.oid, p.priv)`,
    );
    expect(rows).toEqual([]);
  });

  it("lets nobody outside the HerPages roles call a function or see the schema", async () => {
    const { rows: open } = await db.admin.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'hp' and exists (
         select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)`,
    );
    expect(open).toEqual([]);
    await db.admin.query("create role outsider login");
    const { rows } = await db.admin.query("select has_schema_privilege('outsider', 'hp', 'usage') as sees");
    expect(rows[0].sees).toBe(false);
  });

  it("pins the search path of every function that runs with extra rights", async () => {
    const { rows } = await db.admin.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'hp' and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false)`,
    );
    expect(rows).toEqual([]);
  });

  it("has no 'everyone' rule except the catalog version number", async () => {
    const { rows } = await db.admin.query(
      "select tablename from pg_policies where schemaname = 'hp' and (qual = 'true' or roles = '{public}')",
    );
    expect(rows).toEqual([{ tablename: "catalog_revisions" }]);
  });

  it("has nowhere to store a Page, a name, a birthday, an interest or a location", async () => {
    const { rows } = await db.admin.query(
      `select table_name, column_name from information_schema.columns where table_schema = 'hp'
       and (table_name ~ '(page|journal|diary|goal|routine|interest|photo)'
         or column_name ~ '(birth|dob|gender|latitude|longitude|location|phone|address|diary|interest)')`,
    );
    expect(rows).toEqual([]);
  });

  it("works out who is asking once, not once for every record of a table that grows with people", async () => {
    // Otherwise PostgreSQL reads the whole table for each question. `pnpm --filter @herpages/api load` measures it.
    const { rows } = await db.admin.query(
      `select tablename, policyname, qual from pg_policies where schemaname = 'hp' and tablename in ('policy_subjects', 'consents',
         'relationships', 'applications', 'opportunities', 'devices', 'vaults', 'delegations', 'group_members', 'safety_contacts', 'deletion_jobs')`);
    expect(rows.length).toBeGreaterThan(10);
    // An application is checked by itself, but only after the programs she may read have narrowed them down.
    const perRecord = rows.map(({ tablename, policyname, qual }) =>
      [`${tablename}.${policyname}`, qual.replace(/\( SELECT hp\.\w+\([^()]*(\[[^\]]*\])?[^()]*\) AS \w+\)/g, "").match(/hp\.\w+\(/g)]).filter(([, calls]) => calls);
    expect(perRecord).toEqual([["applications.partner_applications", ["hp.partner_may_read("]]]);
  });

  it("finds what points to a row that is erased without reading whole tables", async () => {
    // A reference that is emptied or removed with its parent is one whose parent is expected to go.
    const { rows } = await db.admin.query(
      `select c.conrelid::regclass::text as child, c.conname as reference from pg_constraint c
       where c.contype = 'f' and c.connamespace = 'hp'::regnamespace and c.confdeltype in ('c', 'n')
         and not exists (select from pg_index i where i.indrelid = c.conrelid and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] = c.conkey)`);
    expect(rows).toEqual([]);
  });

  it("does not let the API's login act as the assurance provider, an operator or the worker", async () => {
    await expect(db.api.asAssuranceAdapter((q) => q.rows("select 1"))).rejects.toMatchObject(denied);
    await expect(db.api.asOperator((q) => q.rows("select 1"))).rejects.toMatchObject(denied);
    await expect(db.api.asBilling((q) => q.rows("select 1"))).rejects.toMatchObject(denied);
    await expect(db.api.asWorker((q) => q.rows("select 1"))).rejects.toMatchObject(denied);
    await expect(db.worker.asUser(randomUUID(), (q) => q.rows("select 1"))).rejects.toMatchObject(denied);
  });
});

describe("accounts", () => {
  it("shows a person their own account and nobody else's", async () => {
    const [a, b] = [await newPerson(db), await newPerson(db)];
    const seen = await db.api.asUser(a.principal, (q) => q.rows<{ id: string }>("select id from hp.principals"));
    expect(seen).toEqual([{ id: a.principal }]);
    expect(await db.api.asUser(a.principal, (q) =>
      q.rows("select id from hp.policy_subjects where principal_id = $1", [b.principal]))).toEqual([]);
  });

  it("shows nothing to an unknown or missing identity", async () => {
    await newPerson(db);
    for (const who of [randomUUID(), ""]) {
      expect(await db.api.asUser(who, (q) => q.rows("select id from hp.principals"))).toEqual([]);
      expect(await db.api.asUser(who, (q) => q.rows("select id from hp.policy_subjects"))).toEqual([]);
    }
  });

  it("does not carry one person's identity over to the next request on the same connection", async () => {
    const a = await newPerson(db);
    await db.api.asUser(a.principal, (q) => q.rows("select 1"));
    const { who } = await db.api.asPublic((q) => q.one<{ who: string | null }>(
      "select nullif(current_setting('hp.principal_id', true), '') as who"));
    expect(who).toBeNull();
  });

  it("does not reveal the sign-in id or the assurance reference", async () => {
    const a = await newPerson(db);
    await expect(db.api.asUser(a.principal, (q) => q.rows("select auth_user_id from hp.principals")))
      .rejects.toMatchObject(denied);
    await expect(db.api.asUser(a.principal, (q) => q.rows("select assurance_reference from hp.policy_subjects")))
      .rejects.toMatchObject(denied);
  });

  it("refuses staff roles to someone who is not an assured adult, and ends them by itself", async () => {
    const unknown = await newPerson(db, "unknown");
    await expect(db.privileged.asOperator((q) =>
      q.rows("select hp.grant_staff_role($1, 'editor', 30)", [unknown.principal])))
      .rejects.toMatchObject({ code: "ASSURANCE_REQUIRED" });
    const adult = await newPerson(db);
    await db.privileged.asOperator((q) => q.rows("select hp.grant_staff_role($1, 'editor', 1)", [adult.principal]));
    const isEditor = () => db.api.asUser(adult.principal, (q) => q.one("select hp.is_staff('editor') as yes"));
    expect(await isEditor()).toEqual({ yes: true });
    await db.admin.query("update hp.staff_roles set granted_at = now() - interval '2 days', expires_at = now() - interval '1 minute' where principal_id = $1", [adult.principal]);
    expect(await isEditor()).toEqual({ yes: false });
  });
});
