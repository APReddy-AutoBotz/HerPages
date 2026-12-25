import type { SignInDirectory } from "./worker.js";

/** Uses the project's secret key, which only the worker has. The API never sees it. */
export function supabaseDirectory(projectUrl: string, secretKey: string, request: typeof fetch = fetch): SignInDirectory {
  const base = projectUrl.replace(/\/$/, "");
  return {
    async remove(authUserId) {
      const response = await request(`${base}/auth/v1/admin/users/${encodeURIComponent(authUserId)}`, {
        method: "DELETE",
        headers: { apikey: secretKey, authorization: `Bearer ${secretKey}` },
        signal: AbortSignal.timeout(10_000),
      });
      // Already gone is what we wanted.
      if (!response.ok && response.status !== 404) throw new Error(`Sign-in provider answered ${response.status}`);
    },
  };
}
