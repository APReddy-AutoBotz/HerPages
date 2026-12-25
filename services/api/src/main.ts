import { ServiceDatabase } from "@herpages/service-db";
import contract from "../../../contracts/feature-flags.json" with { type: "json" };
import { buildApp } from "./app.js";
import { supabaseVerifier } from "./auth.js";
import { parseFieldKeys, readConfig, storageSettings } from "./config.js";
import { s3Store } from "./object-store.js";

const config = readConfig(process.env);
const { SUPABASE_URL, DATABASE_URL, FIELD_KEYS } = config;
if (!SUPABASE_URL || !DATABASE_URL || !FIELD_KEYS) {
  throw new Error("The API needs SUPABASE_URL, DATABASE_URL and FIELD_KEYS. See .env.example.");
}

const db = new ServiceDatabase({
  connectionString: DATABASE_URL,
  ...(config.DATABASE_CA ? { ca: config.DATABASE_CA } : {}),
});
// Switches come from the reviewed file in the repository. There is no setting that can
// turn on a gated feature without a code change.
const storage = storageSettings(config);
const app = buildApp(
  {
    db, verifyToken: supabaseVerifier(SUPABASE_URL), flags: contract.flags, fields: parseFieldKeys(FIELD_KEYS),
    ...(storage ? { objects: s3Store(storage) } : {}),
    ...(config.WEBSITE_KEY ? { websiteKey: config.WEBSITE_KEY } : {}),
  },
  { trustedProxies: config.TRUSTED_PROXIES },
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void app.close().then(() => db.close()).then(() => process.exit(0));
  });
}
await app.listen({ port: config.API_PORT, host: config.API_HOST });
