/**
 * Starts the three server images the way a host would: settings from the files that
 * "pnpm project:setup" writes, against an empty database and a stand-in for the project.
 * Build them first: `docker build --target api -t herpages-api .`, the same for worker and web.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as rest } from "node:timers/promises";
import { startLocalPostgres } from "@herpages/service-db/testing";
import { startProjectStandIn } from "../src/__tests__/project-stand-in.js";
import { setUp } from "../src/setup.js";

const [API, WEB] = [4491, 4490];
const folder = mkdtempSync(join(tmpdir(), "herpages-containers-"));
const db = await startLocalPostgres({ empty: true, passwords: true });
const project = await startProjectStandIn();
const started: string[] = [];
const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();

function run(part: "api" | "worker" | "web", values: Record<string, string>) {
  const id = docker("run", "--detach", "--network", "host", "--read-only", "--cap-drop", "ALL", "--env-file", join(folder, `${part}.env`),
    ...Object.entries(values).flatMap(([name, value]) => ["--env", `${name}=${value}`]), `herpages-${part}`);
  started.push(id);
  return id;
}
async function until(what: string, ready: () => Promise<boolean>) {
  for (let tries = 0; tries < 60; tries += 1) {
    if (await ready().catch(() => false)) return void console.log(`ok  ${what}`);
    await rest(500);
  }
  throw new Error(`This did not happen: ${what}`);
}

try {
  writeFileSync(join(folder, "owner.env"), Object.entries({
    DATABASE_ADDRESS: db.ownerUrl, DATABASE_PASSWORD: "x", SUPABASE_URL: project.origin, SUPABASE_PUBLISHABLE_KEY: "sb_publishable_made_up",
    SUPABASE_SECRET_KEY: "sb_secret_made_up_for_tests", STORAGE_ACCESS_KEY_ID: "made-up-storage-key", STORAGE_SECRET_ACCESS_KEY: "x", STORAGE_REGION: "ap-south-1",
  }).map(([name, value]) => `${name}='${value}'`).join("\n"));
  await setUp(() => undefined, folder);

  const api = run("api", { API_HOST: "127.0.0.1", API_PORT: String(API) });
  await until("the API starts and reaches the database", async () => (await fetch(`http://127.0.0.1:${API}/ready`)).ok);
  const catalog = await fetch(`http://127.0.0.1:${API}/v1/catalog/opportunities`);
  if (catalog.ok) throw new Error("The hosted API answers for a part that is switched off.");
  console.log("ok  the parts that wait for a review are off");

  const worker = run("worker", {});
  await until("the worker works through its queue", async () => docker("logs", worker).includes('"event":"queue"'));

  run("web", { API_URL: `http://127.0.0.1:${API}`, HOSTNAME: "127.0.0.1", PORT: String(WEB) });
  await until("the website opens", async () => (await (await fetch(`http://127.0.0.1:${WEB}/`)).text()).includes("HerPages"));

  for (const id of [api, worker]) {
    if (docker("exec", id, "id", "-u") === "0") throw new Error("A container runs as root.");
  }
  console.log("ok  nothing runs as root");
} catch (error) {
  for (const id of started) console.error(docker("logs", "--tail", "30", id));
  throw error;
} finally {
  for (const id of started) docker("rm", "--force", id);
  await project.stop();
  await db.stop();
  rmSync(folder, { recursive: true, force: true });
}
