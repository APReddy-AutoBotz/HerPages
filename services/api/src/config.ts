import { z } from "zod";
import { FieldCrypto } from "./field-crypto.js";

/** Private bucket for encrypted backups. Leave all five out to run without backup. */
export const StorageFields = {
  STORAGE_ENDPOINT: z.url().optional(),
  STORAGE_BUCKET: z.string().min(1).optional(),
  STORAGE_REGION: z.string().min(1).optional(),
  STORAGE_ACCESS_KEY_ID: z.string().min(1).optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().min(1).optional(),
};
type StorageEnvironment = { [name in keyof typeof StorageFields]?: string | undefined };

/** Hosting panels and Docker take one line only, so line breaks may be written as \\n. */
export const CertificateText = z.string().transform((text) => text.replaceAll("\\n", "\n")).optional();

const Environment = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  API_HOST: z.string().min(1).default("127.0.0.1"),
  SUPABASE_URL: z.url().optional(),
  DATABASE_URL: z.string().startsWith("postgres").optional(),
  DATABASE_CA: CertificateText,
  // "1:<base64 of 32 bytes>,2:<...>"; the highest number is used for new values.
  FIELD_KEYS: z.string().optional(),
  ...StorageFields,
  // Number of proxies in front of the API whose client address may be believed.
  TRUSTED_PROXIES: z.coerce.number().int().min(0).max(5).default(0),
  // Shared with the website, which speaks for many visitors from one address.
  WEBSITE_KEY: z.string().min(32).optional(),
});

export type Config = ReturnType<typeof readConfig>;

export function parseFieldKeys(text: string): FieldCrypto {
  return new FieldCrypto(
    new Map(
      text.split(",").map((part) => {
        const at = part.indexOf(":");
        return [Number(part.slice(0, at)), Buffer.from(part.slice(at + 1), "base64")] as const;
      }),
    ),
  );
}

/** Empty strings from a copied .env.example count as not set. */
export function readConfig(env: Record<string, string | undefined>) {
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const parsed = Environment.safeParse(set);
  if (!parsed.success) {
    // Names only: a value could be a password.
    const names = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
    throw new Error(`These settings are missing or not valid: ${names.join(", ")}`);
  }
  return parsed.data;
}

/** All of the storage settings, or none. Some without the others is a mistake worth stopping for. */
export function storageSettings(config: StorageEnvironment) {
  const { STORAGE_ENDPOINT, STORAGE_BUCKET, STORAGE_REGION, STORAGE_ACCESS_KEY_ID, STORAGE_SECRET_ACCESS_KEY } = config;
  const all = [STORAGE_ENDPOINT, STORAGE_BUCKET, STORAGE_REGION, STORAGE_ACCESS_KEY_ID, STORAGE_SECRET_ACCESS_KEY];
  if (all.every((value) => value === undefined)) return null;
  if (!STORAGE_ENDPOINT || !STORAGE_BUCKET || !STORAGE_REGION || !STORAGE_ACCESS_KEY_ID || !STORAGE_SECRET_ACCESS_KEY) {
    throw new Error("Set all of the STORAGE_ settings or none of them.");
  }
  return {
    endpoint: STORAGE_ENDPOINT, bucket: STORAGE_BUCKET, region: STORAGE_REGION,
    accessKeyId: STORAGE_ACCESS_KEY_ID, secretAccessKey: STORAGE_SECRET_ACCESS_KEY,
  };
}
