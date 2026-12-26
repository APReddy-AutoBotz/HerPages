// How the real API and database behave with many invented people at once, on this computer.
// It says where a query is slow. It does not say how fast a hosted service will be.
// Usage: pnpm --filter @herpages/api load [seconds for each question]
import { createHash } from "node:crypto";
import { cpus } from "node:os";
import { Worker } from "node:worker_threads";
import { startWorld, WEBSITE_KEY } from "../src/__tests__/world.js";
import { seed, SIZE } from "./seed.js";

const SECONDS = Number(process.argv[2] ?? 5), AT_ONCE = 40;
/** NFR-05: 95 of 100 simple requests are answered within this time. */
const TARGET_MS = 750;
/** The same made-up ids as in seed.ts. */
const id = (text: string) => createHash("md5").update(text).digest("hex").replace(/^(.{8})(.{4}).(.{3}).(.{3})/, "$1-$2-4$3-8$4-");

const world = await startWorld();
const began = Date.now();
await seed(world.db);
console.log(`Invented records written in ${Math.round((Date.now() - began) / 1000)} s: ${JSON.stringify(SIZE)}`);

// Members of circles, owners of vaults and applicants. The limit is per person, so there are many.
const people = await Promise.all(Array.from({ length: 1200 }, async (_, n) => ({ n: n + 1, token: await world.sign(id(`a${n + 1}`)) })));
const staff = await Promise.all(Array.from({ length: 10 }, async (_, n) => ({ n: n + 1001, token: await world.sign(id(`a${n + 1001}`)) })));
const owners = people.slice(0, 200), members = people.slice(100, 200);
const listing = (await world.db.admin.query("select id from hp.opportunities where status = 'published' and deadline > now() limit 1")).rows[0].id;
const page = (await world.call("GET", "/v1/catalog/opportunities?limit=50", { headers: { "x-website-key": WEBSITE_KEY, "x-visitor": "first" } })).body.next_cursor;

const address = await world.app.listen({ port: 0, host: "127.0.0.1" });
const questions: { name: string; path: string; who?: { n: number; token: string }[]; method?: string; body?: object }[] = [
  { name: "Published listings, first page", path: "/v1/catalog/opportunities?limit=50" },
  { name: "Published listings, next page", path: `/v1/catalog/opportunities?limit=50&cursor=${page}` },
  { name: "One listing", path: `/v1/catalog/opportunities/${listing}` },
  { name: "Reviewed activities", path: "/v1/catalog/activities" },
  { name: "Texts to agree to", path: "/v1/notices" },
  { name: "Her account", path: "/v1/me", who: people },
  { name: "What she may do", path: "/v1/me/capabilities", who: people },
  { name: "What she agreed to", path: "/v1/consents", who: people },
  { name: "Her backups", path: "/v1/vaults", who: people },
  { name: "Her phones", path: "/v1/devices", who: people },
  { name: "Her plan", path: "/v1/plan", who: people },
  { name: "Open programs", path: "/v1/programs", who: people },
  { name: "Her applications", path: "/v1/applications", who: people },
  { name: "People she trusts", path: "/v1/safety/contacts", who: people },
  { name: "Circles", path: "/v1/circles", who: people },
  { name: "What was written in a circle", path: `/v1/circles/${id("c3")}/posts`, who: members },
  { name: "People who help her", path: "/v1/delegations", who: people },
  { name: "Children she looks after", path: "/v1/relationships", who: people },
  { name: "Handovers", path: "/v1/transitions", who: people },
  { name: "Mentors she talks to", path: "/v1/mentorships", who: people },
  { name: "Organization's listings", path: "/v1/organizations/{org}/opportunities", who: owners },
  { name: "Organization's applications", path: "/v1/programs/{program}/applications", who: owners },
  { name: "Editors' queue", path: "/v1/editorial/queue", who: staff },
  { name: "Moderators' queue", path: "/v1/moderation/cases", who: staff },
  { name: "Everything held about her", path: "/v1/privacy/export", who: people },
  { name: "Writing in a circle", path: `/v1/circles/${id("c3")}/posts`, who: members, method: "POST", body: { text: "Made-up words" } },
];

const generator = new Worker(`
  const { parentPort, workerData } = require("node:worker_threads");
  const { Agent, request } = require("node:http");
  const { randomUUID } = require("node:crypto");
  const agent = new Agent({ keepAlive: true, maxSockets: workerData.atOnce });
  let visitor = 0;
  const once = (url, q, i) => new Promise((resolve) => {
    const who = q.who && q.who[i % q.who.length];
    const body = q.body && JSON.stringify(q.body);
    const headers = who ? { authorization: "Bearer " + who.token } : { "x-website-key": workerData.key, "x-visitor": "v" + (visitor++ % 5000) };
    if (body) Object.assign(headers, { "content-type": "application/json", "content-length": Buffer.byteLength(body), "idempotency-key": randomUUID() });
    const path = who ? q.path.replace("{org}", workerData.org(who.n)).replace("{program}", workerData.program(who.n)) : q.path;
    const start = performance.now();
    const call = request(url + path, { agent, method: q.method || "GET", headers }, (answer) => { let size = 0; answer.on("data", (d) => size += d.length).on("end", () => resolve({ ms: performance.now() - start, status: answer.statusCode, size })); });
    call.on("error", () => resolve({ ms: performance.now() - start, status: 0, size: 0 }));
    call.end(body);
  });
  const { createHash } = require("node:crypto");
  const id = (t) => createHash("md5").update(t).digest("hex").replace(/^(.{8})(.{4}).(.{3}).(.{3})/, "$1-$2-4$3-8$4-");
  workerData.org = (n) => id("o" + (n % ${SIZE.organizations} + 1));
  workerData.program = (n) => id("g" + (n % ${SIZE.organizations} + 1));
  parentPort.on("message", async ({ url, q, seconds }) => {
    const alone = []; for (let i = 0; i < 10; i++) alone.push((await once(url, q, i)).ms);
    const until = performance.now() + seconds * 1000, all = []; let i = 0;
    await Promise.all(Array.from({ length: workerData.atOnce }, async () => { while (performance.now() < until) all.push(await once(url, q, i++)); }));
    parentPort.postMessage({ all, alone });
  });
`, { eval: true, workerData: { atOnce: AT_ONCE, key: WEBSITE_KEY } });
const ask = (q: (typeof questions)[number]) => new Promise<{ all: { ms: number; status: number; size: number }[]; alone: number[] }>((resolve) => { generator.once("message", resolve); generator.postMessage({ url: address, q, seconds: SECONDS }); });

console.log(`${AT_ONCE} requests at once, ${SECONDS} s each, ${cpus().length} processors shared with the database and the requests\n`);
console.log("| Question | Alone, median ms | Together, 95 of 100 within ms | Answers a second | Largest, KB | Not answered with 2xx |\n|---|---|---|---|---|---|");
let bad = 0;
for (const q of questions) {
  // Each question starts with fresh limits, so that this measures the work and not the refusals.
  await world.db.admin.query("truncate hp.rate_counters");
  const { all, alone } = await ask(q);
  const ms = all.map((x) => x.ms).sort((a, b) => a - b), p95 = ms[Math.floor(ms.length * 0.95)]!;
  const refused = all.filter((x) => x.status !== 429 && (x.status < 200 || x.status > 299)).length, limited = all.filter((x) => x.status === 429).length;
  if (p95 > TARGET_MS || refused > 0) bad++;
  console.log(`| ${q.name} | ${alone.sort((a, b) => a - b)[5]!.toFixed(1)} | ${p95.toFixed(0)} | ${Math.round(all.length / SECONDS)} | ${(Math.max(...all.map((x) => x.size)) / 1024).toFixed(0)} | ${refused}${limited ? ` (and ${limited} over the limit per person)` : ""} |`);
}
const jobs = Date.now();
await world.db.worker.asWorker((q) => q.rows("select hp.run_due_work()"));
await world.db.worker.asWorker((q) => q.rows("select hp.queue_health()"));
console.log(`\nThe worker's regular round: ${Date.now() - jobs} ms`);
await generator.terminate();
await world.stop();
if (bad > 0) { console.error(`${bad} questions are slower than ${TARGET_MS} ms or were refused`); process.exitCode = 1; }
