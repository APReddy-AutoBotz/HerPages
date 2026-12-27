import { secretKeyHeaders } from "@herpages/worker/supabase-directory";
import { BUCKET, PleaseFix, type OwnerSettings } from "./settings.js";

export const LARGEST_FILE = 10_485_760;

interface Bucket { id: string; public: boolean; file_size_limit: number | null }

/** The few calls these commands make to the project, with its secret key. */
export function supabase(owner: OwnerSettings) {
  async function ask(path: string, { method = "GET", body, headers = secretKeyHeaders(owner.secretKey) }: { method?: string; body?: object; headers?: Record<string, string> } = {}) {
    let response: Response;
    try {
      response = await fetch(`${owner.supabaseUrl}${path}`, {
        method,
        headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new PleaseFix(`${owner.supabaseUrl} did not answer. Is SUPABASE_URL right, and is the project running and not paused?`);
    }
    const text = await response.text();
    let value: unknown = null;
    try { value = text ? JSON.parse(text) : null; } catch { /* Some refusals are not JSON. */ }
    return { status: response.status, ok: response.ok, value };
  }
  const anonymous = { apikey: owner.publishableKey };

  return {
    ask,
    settings: () => ask("/auth/v1/settings", { headers: anonymous }),
    signingKeys: () => ask("/auth/v1/.well-known/jwks.json", { headers: {} }),
    /** What anybody with the app's key sees when asking the project for our tables. */
    tables: () => ask("/rest/v1/principals?select=id&limit=1", { headers: { ...anonymous, "accept-profile": "hp" } }),
    withoutAnyKey: (path: string) => ask(path, { headers: {} }),
    async bucket(): Promise<Bucket | null> {
      const { ok, status, value } = await ask(`/storage/v1/bucket/${BUCKET}`);
      if (ok) return value as Bucket;
      // Storage answers a missing bucket with either of these.
      if (status === 404 || status === 400) return null;
      if (status === 401 || status === 403) throw new PleaseFix("The project did not accept SUPABASE_SECRET_KEY.");
      throw new PleaseFix(`Storage answered ${status}. Try again in a minute.`);
    },
    async keepBucket(): Promise<"made" | "corrected" | "unchanged"> {
      const wanted = { public: false, file_size_limit: LARGEST_FILE };
      const found = await this.bucket();
      if (found && !found.public && found.file_size_limit === LARGEST_FILE) return "unchanged";
      const { ok, status } = found
        ? await ask(`/storage/v1/bucket/${BUCKET}`, { method: "PUT", body: wanted })
        : await ask("/storage/v1/bucket", { method: "POST", body: { id: BUCKET, name: BUCKET, ...wanted } });
      if (!ok) throw new PleaseFix(`The private storage could not be made: Storage answered ${status}.`);
      return found ? "corrected" : "made";
    },
    /** Finds or makes a sign-in and returns a code for it. No email is sent. */
    async signIn(email: string): Promise<{ id: string; code: string }> {
      const { ok, status, value } = await ask("/auth/v1/admin/generate_link", { method: "POST", body: { type: "magiclink", email } });
      const { id, email_otp } = (value ?? {}) as { id?: string; email_otp?: string };
      if (!ok || !id || !email_otp) throw new PleaseFix(`The sign-in service refused to make a sign-in for ${email} (it answered ${status}).`);
      return { id, code: email_otp };
    },
    enterCode: (email: string, code: string) =>
      ask("/auth/v1/verify", { method: "POST", body: { type: "email", email, token: code }, headers: anonymous }),
    removeSignIn: (id: string) => ask(`/auth/v1/admin/users/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}
