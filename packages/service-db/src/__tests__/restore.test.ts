import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, it } from "vitest";
import { makeStaff, newPerson, NOTICE, publishNotices, startLocalPostgres, type LocalPostgres } from "../testing/local-postgres.js";

// The real scripts, on a real backup. A runbook nobody has run is a guess.
const script = (name: string) => fileURLToPath(new URL(`../../../../supabase/${name}`, import.meta.url));
let db: LocalPostgres;
/** A different server, as a new project would be: no records and none of our roles. */
let fresh: LocalPostgres;
let folder: string;
beforeAll(async () => {
  [db, fresh] = await Promise.all([startLocalPostgres(), startLocalPostgres({ empty: true })]);
  await publishNotices(db);
  folder = mkdtempSync(join(tmpdir(), "herpages-restore-"));
});
afterAll(async () => {
  await Promise.all([db?.stop(), fresh?.stop()]);
  rmSync(folder, { recursive: true, force: true });
});
const env = (more: Record<string, string>) => ({ PATH: `${db.bin}:/usr/bin:/bin`, LC_ALL: "C.UTF-8", NODE_ENV: "test" as const, ...more });
const run = (command: string, args: string[], more: Record<string, string> = {}) =>
  execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: env(more) });

it("restores a backup into a new database without bringing back what people ended", async () => {
  const [gone, leaves, stays, locked] = [await newPerson(db), await newPerson(db), await newPerson(db), await newPerson(db)];
  const receipt = async (who: typeof gone) => (await db.api.asUser(who.principal, (q) => q.one<{ id: string }>(
    "select id from hp.record_consent($1, 'adult_community', $2, $3)", [who.subject, NOTICE, who.assurance]))).id;
  const [withdrawn, kept] = [await receipt(leaves), await receipt(stays)];
  const role = await makeStaff(db, leaves, "editor");
  const backup = join(folder, "herpages.dump");
  const endings = join(folder, "endings.csv");
  run(script("backup.sh"), [backup], { SOURCE_URL: db.ownerUrl });

  await db.api.asUser(leaves.principal, (q) => q.rows("select hp.withdraw_consent($1)", [withdrawn]));
  await db.privileged.asOperator((q) => q.rows("select hp.revoke_staff_role($1)", [role]));
  await db.privileged.asOperator((q) => q.rows("select hp.lock_account($1, 'stolen_account')", [locked.principal]));
  const { request_id } = await db.api.asUser(gone.principal, (q) => q.one<{ request_id: string }>("select request_id from hp.request_deletion('account', $1)", [gone.principal]));
  await db.worker.asWorker((q) => q.rows("select hp.process_deletion($1)", [request_id]));
  expect(run(script("export-endings.sh"), [endings], { SOURCE_URL: db.ownerUrl })).toMatch(/^Saved [1-9]/);

  const target = { TARGET_URL: fresh.ownerUrl };
  writeFileSync(join(folder, "empty.csv"), "");
  expect(() => run(script("restore.sh"), [backup, join(folder, "empty.csv")], target)).toThrow(/deleted accounts would come back/);
  expect(run(script("restore.sh"), [backup, endings], target)).toMatch(/^Restored\. Ended again: [1-9]/);
  expect(() => run(script("restore.sh"), [backup, endings], target)).toThrow(/already holds HerPages records/);

  const { rows } = await fresh.admin.query(
    `select (select account_status from hp.principals where id = $1) as gone, (select auth_user_id from hp.principals where id = $1) as sign_in,
       (select state from hp.consents where id = $2) as withdrawn, (select state from hp.consents where id = $3) as kept,
       (select revoked_at is null from hp.staff_roles where id = $4) as editor,
       (select tokens_valid_after > now() - interval '1 minute' from hp.principals where id = $5) as signs_in_again,
       (select account_status from hp.principals where id = $6) as locked`,
    [gone.principal, withdrawn, kept, role, stays.principal, locked.principal]);
  expect(rows[0]).toEqual({ gone: "deleted", sign_in: null, withdrawn: "withdrawn", kept: "active", editor: false, signs_in_again: true, locked: "suspended" });

  // Same roles, same rules, same permissions as a database made by the migrations.
  for (const what of [
    "select rolname, rolsuper, rolinherit, rolbypassrls from pg_roles where rolname like 'hp\\_%' and rolname not like '%\\_test\\_%' order by 1",
    "select r.rolname as role, m.rolname as member from pg_auth_members a join pg_roles r on r.oid = a.roleid join pg_roles m on m.oid = a.member where m.rolname in ('hp_api_login', 'hp_worker_login') order by 1, 2",
    "select tablename, policyname, roles::text, cmd, qual, with_check from pg_policies where schemaname = 'hp' order by 1, 2",
    "select relname, relrowsecurity, relforcerowsecurity, array(select unnest(relacl)::text order by 1) as acl from pg_class where relnamespace = 'hp'::regnamespace and relkind in ('r', 'v', 'S') order by 1",
    "select oid::regprocedure::text as name, prosecdef, proconfig, array(select unnest(proacl)::text order by 1) as acl from pg_proc where pronamespace = 'hp'::regnamespace order by 1",
    "select tgname, tgrelid::regclass::text as on_table, tgenabled from pg_trigger where not tgisinternal order by 1, 2",
    "select array(select unnest(nspacl)::text order by 1) as acl from pg_namespace where nspname = 'hp'",
  ]) {
    const [was, is] = [(await db.admin.query(what)).rows, (await fresh.admin.query(what)).rows];
    expect(was.length, what).toBeGreaterThan(0);
    expect(is, what).toEqual(was);
  }

  // And it works: the API's own login reads as the person who stayed.
  await fresh.admin.query("alter role hp_api_login login");
  expect(await fresh.api.asUser(stays.principal, (q) => q.rows("select id from hp.consents"))).toEqual([{ id: kept }]);
});

it("lets the project's owner act as the operator the way the runbook says", () => {
  const psql = (sql: string) => run(join(db.bin, "psql"), [db.ownerUrl, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql]);
  const act = "begin; set local role hp_operator; select hp.set_assistance_budget(0); select hp.sign_everyone_out(); commit;";
  expect(() => psql(act)).toThrow(/permission denied to set role/);
  psql("grant hp_operator to current_user with set true");
  expect(psql(act).trim()).toMatch(/^\d+$/);
});
