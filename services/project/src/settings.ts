import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

export const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
/** Ignored by git. Everything secret that these commands use or make is in here and nowhere else. */
export const FOLDER = process.env.HERPAGES_SETTINGS ?? join(ROOT, ".herpages");
export const BUCKET = "herpages-encrypted-backups";

/** Something the person running the command can put right. Shown without a stack trace. */
export class PleaseFix extends Error {}

const TEMPLATE = `# HerPages: what the setup needs from your Supabase project.
# Fill in the values between the quotes, save this file and run the same command again.
# Never send this file to anybody and never add it to the repository.

# Supabase, "Connect" button at the top, "Session pooler". Copy the address as it is.
DATABASE_ADDRESS=''
# The database password from when the project was made (Database, Settings, "Reset database password" makes a new one).
DATABASE_PASSWORD=''

# Project Settings, "API Keys": the address of the project and the two keys.
SUPABASE_URL=''
SUPABASE_PUBLISHABLE_KEY=''
SUPABASE_SECRET_KEY=''

# Storage, "S3", "Access keys", "New access key". Both parts are shown only once.
STORAGE_ACCESS_KEY_ID=''
STORAGE_SECRET_ACCESS_KEY=''
# The region shown on the same page. May stay empty if the database address names it.
STORAGE_REGION=''

# Write yes only if this project will never hold anything but made-up people.
# It allows "pnpm project:try", where the parts that wait for expert reviews can be used.
MADE_UP_PEOPLE_ONLY=''
`;

export interface OwnerSettings {
  /** Session connection as the project's owner, password included. */
  ownerUrl: string;
  ca?: string;
  supabaseUrl: string;
  publishableKey: string;
  secretKey: string;
  storage: { endpoint: string; region: string; accessKeyId: string; secretAccessKey: string };
  madeUpOnly: boolean;
}

export type Values = Record<string, string>;

export function readValues(name: string, folder = FOLDER): Values {
  const file = join(folder, name);
  return existsSync(file) ? (parseEnv(readFileSync(file, "utf8")) as Values) : {};
}

/** One line for each value and no quotes: Node, Docker and the hosting panels all read this alike. */
export function writeValues(name: string, about: string, values: Values, folder = FOLDER): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const lines = Object.entries(values).map(([key, value]) => {
    if (/[\r\n#'"]/.test(value)) throw new Error(`${key} cannot be written to a settings file.`);
    return `${key}=${value}`;
  });
  writeFileSync(join(folder, name), `# ${about}\n# Made by "pnpm project:setup". Secret: never share or commit it.\n${lines.join("\n")}\n`, { mode: 0o600 });
}

export const oneLine = (certificate: string) => certificate.trim().replaceAll(/\r?\n/g, "\\n");

const isLocal = (hostname: string) => ["127.0.0.1", "localhost"].includes(hostname);

/** Reads what the owner filled in and says plainly what is missing or was copied from the wrong place. */
export function ownerSettings(folder = FOLDER): OwnerSettings {
  const file = join(folder, "owner.env");
  if (!existsSync(file)) {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    writeFileSync(file, TEMPLATE, { mode: 0o600 });
    throw new PleaseFix(`I made ${file}. Fill it in as its notes say, save it and run this command again.`);
  }
  const given = Object.fromEntries(Object.entries(readValues("owner.env", folder)).map(([name, value]) => [name, value.trim()]));
  const missing = ["DATABASE_ADDRESS", "DATABASE_PASSWORD", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "STORAGE_ACCESS_KEY_ID", "STORAGE_SECRET_ACCESS_KEY"]
    .filter((name) => !given[name]);
  if (missing.length > 0) throw new PleaseFix(`Still empty in ${file}: ${missing.join(", ")}.`);

  let database: URL;
  let project: URL;
  try {
    // The copied address has [YOUR-PASSWORD] in it, which is not a password.
    database = new URL(given.DATABASE_ADDRESS!);
    project = new URL(given.SUPABASE_URL!);
  } catch {
    throw new PleaseFix("DATABASE_ADDRESS starts with postgresql:// and SUPABASE_URL with https://. One of them does not look like that.");
  }
  database.password = encodeURIComponent(given.DATABASE_PASSWORD!);
  database.search = "";
  if (/^db\..*\.supabase\.co$/.test(database.hostname)) {
    throw new PleaseFix("DATABASE_ADDRESS is the direct connection, which most home networks cannot reach. Copy the one called \"Session pooler\".");
  }
  if (database.port === "6543") throw new PleaseFix("DATABASE_ADDRESS is the \"Transaction pooler\". Copy the one called \"Session pooler\" (port 5432).");
  const local = isLocal(project.hostname);
  if (!local && project.protocol !== "https:") throw new PleaseFix("SUPABASE_URL has to start with https://.");
  const reference = project.hostname.split(".")[0]!;
  const loginReference = decodeURIComponent(database.username).split(".")[1];
  if (!local && loginReference && loginReference !== reference) {
    throw new PleaseFix(`DATABASE_ADDRESS belongs to the project ${loginReference} and SUPABASE_URL to ${reference}. They have to be the same project.`);
  }
  if (given.SUPABASE_PUBLISHABLE_KEY!.startsWith("sb_secret_") || given.SUPABASE_SECRET_KEY!.startsWith("sb_publishable_")) {
    throw new PleaseFix("The publishable key and the secret key are swapped. The publishable key goes into the app, so this matters.");
  }
  const region = given.STORAGE_REGION || /^aws-\d+-([a-z0-9-]+)\.pooler\./.exec(database.hostname)?.[1];
  if (!region) throw new PleaseFix("STORAGE_REGION is empty and the database address does not name it. It is on the Storage, \"S3\" page.");
  const storageHost = local ? project.origin : `https://${reference}.storage.supabase.co`;
  return {
    ownerUrl: database.toString(),
    ...(isLocal(database.hostname) ? {} : { ca: readFileSync(join(ROOT, "supabase/supabase-root-2021.crt"), "utf8") }),
    supabaseUrl: project.origin,
    publishableKey: given.SUPABASE_PUBLISHABLE_KEY!,
    secretKey: given.SUPABASE_SECRET_KEY!,
    storage: { endpoint: `${storageHost}/storage/v1/s3`, region, accessKeyId: given.STORAGE_ACCESS_KEY_ID!, secretAccessKey: given.STORAGE_SECRET_ACCESS_KEY! },
    madeUpOnly: given.MADE_UP_PEOPLE_ONLY?.toLowerCase() === "yes",
  };
}
