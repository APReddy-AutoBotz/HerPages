import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { connection } from "@herpages/service-db";
import pg from "pg";
import { PleaseFix, ROOT, type OwnerSettings } from "./settings.js";

export interface Migration { version: string; name: string; sql: string }

export function migrations(folder = join(ROOT, "supabase/migrations")): Migration[] {
  return readdirSync(folder).filter((file) => file.endsWith(".sql")).sort().map((file) => {
    const [, version, name] = /^(\d+)_(.+)\.sql$/.exec(file) ?? [];
    if (!version || !name) throw new Error(`${file} is not named like a migration.`);
    // A checkout on Windows may have other line endings, which are not a change.
    return { version, name, sql: readFileSync(join(folder, file), "utf8").replaceAll("\r\n", "\n") };
  });
}

export async function openAsOwner(owner: OwnerSettings): Promise<pg.Client> {
  const client = new pg.Client({ ...connection(owner.ownerUrl, owner.ca), connectionTimeoutMillis: 15_000 });
  client.on("error", () => undefined);
  try {
    await client.connect();
  } catch (error) {
    const { message, code } = error as Error & { code?: string };
    if (code === "28P01" || /password authentication failed/.test(message)) {
      throw new PleaseFix("The database did not accept DATABASE_PASSWORD. You can set a new one in Supabase under Database, Settings.");
    }
    throw new PleaseFix(`The database did not answer: ${message}`);
  }
  return client;
}

/** The same table the Supabase command line keeps, so either can carry on after the other. */
const HISTORY = `
  create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (version text not null primary key);
  alter table supabase_migrations.schema_migrations add column if not exists statements text[], add column if not exists name text;`;

export async function appliedMigrations(client: pg.Client): Promise<Map<string, string | null>> {
  const { rows: [table] } = await client.query("select to_regclass('supabase_migrations.schema_migrations') is not null as there");
  if (!table.there) return new Map();
  const { rows } = await client.query("select version, statements from supabase_migrations.schema_migrations");
  // One statement means it was recorded here, whole. The Supabase command line splits files up.
  return new Map(rows.map((row) => [row.version, row.statements?.length === 1 ? row.statements[0] : null]));
}

/** Files that were applied and have been edited since: the database no longer matches the code. */
export const changedSince = (files: Migration[], applied: Map<string, string | null>) =>
  files.filter(({ version, sql }) => applied.get(version) != null && applied.get(version) !== sql).map((file) => file.name);

/** Applies what is missing, each file whole or not at all. Running it again does nothing. */
export async function migrate(client: pg.Client, files = migrations()): Promise<string[]> {
  await client.query("select pg_advisory_lock(hashtext('herpages project setup'))");
  try {
    await client.query(HISTORY);
    const applied = await appliedMigrations(client);
    const changed = changedSince(files, applied);
    if (changed.length > 0) throw new PleaseFix(`These steps were changed after this database had them: ${changed.join(", ")}. Add a new step instead.`);
    const { rows: [state] } = await client.query("select to_regnamespace('hp') is not null as there");
    if (state.there && !files.some((file) => applied.has(file.version))) {
      throw new PleaseFix("This database already has HerPages tables that were not made by this command. Use an empty project.");
    }
    const newest = files.findLast((file) => applied.has(file.version))?.version ?? "";
    const missing = files.filter((file) => !applied.has(file.version));
    const late = missing.filter((file) => file.version < newest);
    if (late.length > 0) throw new PleaseFix(`These steps are missing although later ones are there: ${late.map((f) => f.name).join(", ")}.`);
    for (const { version, name, sql } of missing) {
      await client.query("begin");
      try {
        await client.query(sql);
        await client.query("insert into supabase_migrations.schema_migrations (version, name, statements) values ($1, $2, $3)", [version, name, [sql]]);
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw new PleaseFix(`The database step ${name} failed and was undone: ${(error as Error).message}`);
      }
    }
    return missing.map((file) => file.name);
  } finally {
    await client.query("select pg_advisory_unlock(hashtext('herpages project setup'))").catch(() => undefined);
  }
}

/**
 * What PostgreSQL stores for a password (RFC 5803). Made here, so that the password itself is
 * never part of a statement that the database might write to its log.
 */
export function scramVerifier(password: string, salt = randomBytes(16), rounds = 4096): string {
  const salted = pbkdf2Sync(password, salt, rounds, 32, "sha256");
  const mac = (words: string) => createHmac("sha256", salted).update(words).digest();
  const stored = createHash("sha256").update(mac("Client Key")).digest("base64");
  return `SCRAM-SHA-256$${rounds}:${salt.toString("base64")}$${stored}:${mac("Server Key").toString("base64")}`;
}

export const newPassword = () => randomBytes(32).toString("hex");

export async function setLoginPassword(client: pg.Client, login: "hp_api_login" | "hp_worker_login", password: string) {
  await client.query(`alter role ${login} login password '${scramVerifier(password)}'`);
}

/** The same server and database, as one of the narrow logins. The shared pooler wants the project's name in it. */
export function loginUrl(ownerUrl: string, login: string, password: string): string {
  const url = new URL(ownerUrl);
  const reference = decodeURIComponent(url.username).split(".")[1];
  url.username = reference ? `${login}.${reference}` : login;
  url.password = password;
  return url.toString();
}

/** Lets the project's owner take on a narrow role for one transaction, as the runbook describes. */
export async function allowOwner(client: pg.Client, role: "hp_operator" | "hp_assurance") {
  const { rows: [{ version }] } = await client.query("select current_setting('server_version_num')::int as version");
  await client.query(`grant ${role} to current_user${version >= 160000 ? " with set true" : ""}`);
}

export async function asRole<T extends pg.QueryResultRow>(client: pg.Client, role: "hp_operator" | "hp_assurance", sql: string, values: unknown[] = []): Promise<T[]> {
  await client.query("begin");
  try {
    await client.query(`set local role ${role}`);
    const { rows } = await client.query<T>(sql, values);
    await client.query("commit");
    return rows;
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}
