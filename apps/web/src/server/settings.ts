/** Read when used, so the same build runs with or without the service connected. */
const read = (name: string) => process.env[name]?.trim().replace(/\/$/, "") || null;

export const apiUrl = () => read("API_URL");

export const websiteKey = () => read("WEBSITE_KEY");

export function signInProvider() {
  const url = read("SUPABASE_URL");
  const key = read("SUPABASE_PUBLISHABLE_KEY");
  return url && key ? { url: `${url}/auth/v1`, key } : null;
}

/** Only a local run over plain http sets this. Everywhere else cookies need https. */
export const insecureLocal = () => process.env.WEB_LOCAL_HTTP === "1";
