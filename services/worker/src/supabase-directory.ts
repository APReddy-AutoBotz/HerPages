import type { SignInDirectory } from "./worker.js";

/**
 * How the project's secret key is sent. The older kind is itself a sign-in token and has to be
 * sent as one too; the newer kind (sb_secret_…) is not, and Supabase wants it in `apikey` only.
 */
export const secretKeyHeaders = (key: string): Record<string, string> =>
  key.startsWith("sb_") ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` };

/** Uses the project's secret key, which only the worker has. The API never sees it. */
export function supabaseDirectory(projectUrl: string, secretKey: string, request: typeof fetch = fetch): SignInDirectory {
  const base = projectUrl.replace(/\/$/, "");
  return {
    async remove(authUserId) {
      const response = await request(`${base}/auth/v1/admin/users/${encodeURIComponent(authUserId)}`, {
        method: "DELETE",
        headers: secretKeyHeaders(secretKey),
        signal: AbortSignal.timeout(10_000),
      });
      // Already gone is what we wanted.
      if (!response.ok && response.status !== 404) throw new Error(`Sign-in provider answered ${response.status}`);
    },
  };
}
