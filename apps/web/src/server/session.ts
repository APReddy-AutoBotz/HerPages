import { cookies } from "next/headers";
import { insecureLocal, signInProvider } from "./settings";

/**
 * The sign-in lives in cookies that page scripts cannot read, and is sent only by this
 * server to the API. What it allows is decided by the API every time.
 */
export const ACCESS = "hp_access";
export const RENEW = "hp_renew";

export interface Tokens {
  access_token: string;
  refresh_token: string;
}

export const cookieOptions = () =>
  ({ httpOnly: true, secure: !insecureLocal(), sameSite: "lax", path: "/work", maxAge: 12 * 60 * 60 }) as const;

export const readSession = async () => (await cookies()).get(ACCESS)?.value ?? null;

export async function saveSession(tokens: Tokens) {
  const jar = await cookies();
  jar.set(ACCESS, tokens.access_token, cookieOptions());
  jar.set(RENEW, tokens.refresh_token, cookieOptions());
}

export async function forgetSession() {
  const jar = await cookies();
  for (const name of [ACCESS, RENEW]) jar.set(name, "", { ...cookieOptions(), maxAge: 0 });
}

/** Reads the token without checking it. Good for deciding when to renew or what to show, never for access. */
export function peek(token: string): { exp?: number; aal?: string } {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

export class SignInProblem extends Error {}

/** `refused` says what a refusal means where no code has been typed yet. */
export async function askProvider<T>(path: string, options: { method?: string; body?: object; token?: string; refused?: string } = {}): Promise<T> {
  const provider = signInProvider();
  if (!provider) throw new SignInProblem("Signing in is not open yet.");
  let response: Response;
  try {
    response = await fetch(`${provider.url}${path}`, {
      method: options.method ?? "POST",
      headers: {
        apikey: provider.key,
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
        ...(options.body ? { "content-type": "application/json" } : {}),
      },
      ...(options.body ? { body: JSON.stringify(options.body) } : {}),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new SignInProblem("Signing in is not possible right now. Try again in a few minutes.");
  }
  if (response.status === 429) throw new SignInProblem("Too many tries. Wait a few minutes, then ask for a new code.");
  if (response.status >= 500) throw new SignInProblem("Signing in is not possible right now. Try again in a few minutes.");
  if (!response.ok) throw new SignInProblem(options.refused ?? "That code is not right or is too old. Check it, or ask for a new one.");
  return (response.status === 204 ? undefined : await response.json().catch(() => undefined)) as T;
}

export const renew = (refresh: string) => askProvider<Tokens>("/token?grant_type=refresh_token", { body: { refresh_token: refresh } });
