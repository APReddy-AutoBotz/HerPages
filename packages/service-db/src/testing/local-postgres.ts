import { execFileSync } from "node:child_process";
import { chmodSync, chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { ServiceDatabase } from "../database.js";

export * from "./people.js";

const MIGRATIONS = fileURLToPath(new URL("../../../../supabase/migrations/", import.meta.url));

export function migrationFiles(): { name: string; sql: string }[] {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS, name), "utf8") }));
}

function binaries(): string {
  // Elsewhere than on Debian and Ubuntu, for example a Mac.
  if (process.env.POSTGRES_BIN) return process.env.POSTGRES_BIN;
  const root = "/usr/lib/postgresql";
  const versions = existsSync(root) ? readdirSync(root).filter((v) => /^\d+$/.test(v)) : [];
  const newest = versions.map(Number).sort((a, b) => b - a)[0];
  if (newest === undefined) {
    throw new Error("These tests need a local PostgreSQL server (Debian or Ubuntu: apt install postgresql).");
  }
  return `${root}/${newest}/bin`;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

export interface LocalPostgres {
  /** The API's own login: owns nothing, must pick a role. */
  api: ServiceDatabase;
  worker: ServiceDatabase;
  /** Stands in for the assurance provider and a human operator in tests. */
  privileged: ServiceDatabase;
  /** For the command-line tools: what a hosted project's owner would use. */
  ownerUrl: string;
  bin: string;
  apiUrl: string;
  workerUrl: string;
  /** Superuser connection for arranging and inspecting, never for behaviour under test. */
  admin: pg.Client;
  stop(): Promise<void>;
}

/**
 * A real, throwaway PostgreSQL server with the real migrations. Listens on loopback only.
 * With `passwords`, the two service logins have to prove who they are, as on a hosted project.
 */
export async function startLocalPostgres({ empty = false, passwords = false, pickPort = freePort } = {}): Promise<LocalPostgres> {
  const bin = binaries();
  const dir = mkdtempSync(join(tmpdir(), "herpages-pg-"));
  const data = join(dir, "data");
  // PostgreSQL refuses to run as root, which is what a container often is.
  const asRoot = process.getuid?.() === 0;
  const id = (flag: string) => Number(execFileSync("id", [flag, "postgres"], { encoding: "utf8" }));
  const owner = asRoot ? { uid: id("-u"), gid: id("-g") } : {};
  if (asRoot) chownSync(dir, owner.uid!, owner.gid!);
  chmodSync(dir, 0o700);
  const run = (tool: string, args: string[]) =>
    execFileSync(join(bin, tool), args, { ...owner, cwd: dir, stdio: "pipe", env: { PATH: "/usr/bin:/bin", LC_ALL: "C.UTF-8", NODE_ENV: "test" } });

  run("initdb", ["-D", data, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--no-sync"]);
  if (passwords) {
    const rules = join(data, "pg_hba.conf");
    writeFileSync(rules, `host all hp_api_login,hp_worker_login 127.0.0.1/32 scram-sha-256\n${readFileSync(rules, "utf8")}`);
  }
  // A port that was free a moment ago can be taken by another test before PostgreSQL has it.
  // Only that is worth another port. Anything else is reported in PostgreSQL's own words.
  const start = async (tries = 5): Promise<number> => {
    const port = await pickPort();
    const log = join(dir, `log-${tries}`);
    try {
      run("pg_ctl", ["-D", data, "-l", log, "-w", "-o",
        `-c listen_addresses=127.0.0.1 -c port=${port} -c unix_socket_directories= -c fsync=off -c timezone=UTC`, "start"]);
      return port;
    } catch (error) {
      const reason = existsSync(log) ? readFileSync(log, "utf8") : String(error);
      if (tries > 1 && reason.includes("Address already in use")) return start(tries - 1);
      throw new Error(`PostgreSQL did not start on port ${port}: ${reason}`, { cause: error });
    }
  };
  const port = await start();

  const url = (user: string) => `postgres://${user}@127.0.0.1:${port}/postgres`;
  const admin = new pg.Client({ connectionString: url("postgres") });
  await admin.connect();
  // A hosted project's owner is not a superuser, so the migrations must not need one.
  await admin.query("create role project_owner login createrole bypassrls; grant create on database postgres to project_owner");
  for (const { name, sql } of empty ? [] : migrationFiles()) {
    try {
      await admin.query(`begin; set local role project_owner; ${sql}; commit;`);
    } catch (error) {
      await admin.query("rollback");
      throw new Error(`Migration ${name} failed: ${(error as Error).message}`, { cause: error });
    }
  }
  if (!empty) await admin.query(`
    alter role hp_api_login login;
    alter role hp_worker_login login;
    create role hp_test_privileged login noinherit;
    grant hp_assurance, hp_operator, hp_billing to hp_test_privileged;`);

  const api = new ServiceDatabase({ connectionString: url("hp_api_login") });
  const worker = new ServiceDatabase({ connectionString: url("hp_worker_login") });
  const privileged = new ServiceDatabase({ connectionString: url("hp_test_privileged") });
  return {
    api, worker, privileged, admin, bin,
    ownerUrl: url("project_owner"),
    apiUrl: url("hp_api_login"),
    workerUrl: url("hp_worker_login"),
    async stop() {
      await Promise.all([api.close(), worker.close(), privileged.close(), admin.end()]);
      run("pg_ctl", ["-D", data, "-m", "immediate", "-w", "stop"]);
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
