import { setTimeout as rest } from "node:timers/promises";
import { CertificateText, StorageFields, storageSettings } from "@herpages/api/config";
import { s3Store } from "@herpages/api/object-store";
import { ServiceDatabase } from "@herpages/service-db";
import { z } from "zod";
import { supabaseDirectory } from "./supabase-directory.js";
import { Worker } from "./worker.js";

const env = z.object({
  WORKER_DATABASE_URL: z.string().startsWith("postgres"),
  DATABASE_CA: CertificateText,
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
  ...StorageFields,
}).safeParse(Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== "")));
if (!env.success) {
  throw new Error(`The worker is missing settings: ${env.error.issues.map((i) => i.path.join(".")).join(", ")}`);
}
const { WORKER_DATABASE_URL, DATABASE_CA, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = env.data;

const log = (line: object) => console.log(JSON.stringify({ time: new Date().toISOString(), ...line }));
const db = new ServiceDatabase({
  connectionString: WORKER_DATABASE_URL,
  maxConnections: 3,
  ...(DATABASE_CA ? { ca: DATABASE_CA } : {}),
});
const storage = storageSettings(env.data);
const worker = new Worker({
  db,
  signIns: supabaseDirectory(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY),
  // No push provider has been approved yet, so nothing is sent.
  push: null,
  files: storage ? s3Store(storage) : null,
  log,
});

const stopping = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stopping.abort());

let failures = 0;
let lastReport = 0;
while (!stopping.signal.aborted) {
  let pause = 5_000;
  try {
    if ((await worker.runOnce()) > 0) pause = 0;
    failures = 0;
    if (Date.now() - lastReport > 60_000) {
      lastReport = Date.now();
      log({ event: "queue", ...(await worker.health()) });
    }
  } catch (error) {
    failures += 1;
    pause = Math.min(60_000, 1_000 * 2 ** Math.min(failures, 6));
    log({ event: "pass_failed", kind: (error as Error).name, failures });
  }
  if (pause > 0) await rest(pause, undefined, { signal: stopping.signal }).catch(() => undefined);
}
await db.close();
