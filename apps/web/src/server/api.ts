import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { apiUrl, websiteKey } from "./settings";
import { peek, readSession } from "./session";

export class Refusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly fields: string[] = [],
  ) {
    super(message);
  }
}

interface Call {
  method?: "GET" | "POST" | "PUT";
  body?: object;
  token?: string;
  /** The same key means the same command, so sending a form twice does it once. */
  key?: string;
}

export async function callApi<T>(path: string, { method = "GET", body, token, key }: Call = {}): Promise<T> {
  const base = apiUrl();
  if (!base) throw new Refusal("NOT_CONNECTED", "This is not open yet.");
  const visitor = await visitorHeaders();
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
        ...(key ? { "idempotency-key": key } : {}),
        ...visitor,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
      // Nothing is kept here: a listing that was taken down has to disappear at once.
      cache: "no-store",
    });
  } catch {
    throw new Refusal("DEPENDENCY_UNAVAILABLE", "The service cannot be reached right now. Nothing was changed.");
  }
  if (response.status === 204) return undefined as T;
  const answer = await response.json().catch(() => null);
  if (!response.ok || answer === null) {
    throw new Refusal(answer?.code ?? "DEPENDENCY_UNAVAILABLE", answer?.message ?? "The service is temporarily unavailable.", answer?.fields);
  }
  return answer as T;
}

/** The host in front of this server adds the last address; anything before it could be made up. */
export const visitorAddress = async () => (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim();

/** So that one busy visitor does not use up the limit of all the others. */
async function visitorHeaders(): Promise<Record<string, string>> {
  const key = websiteKey();
  const address = await visitorAddress();
  return key && address ? { "x-website-key": key, "x-visitor": address } : {};
}

/** Sends people where they can fix it, or returns what went wrong. */
function follow(error: unknown): Refusal {
  if (!(error instanceof Refusal)) throw error;
  if (error.code === "UNAUTHENTICATED") redirect("/work/sign-in");
  if (error.code === "SECOND_STEP_REQUIRED") redirect("/work/second-step");
  return error;
}

/** The service insists on the second step too. Asking on the way in saves losing a filled-in form. */
async function workToken(): Promise<string> {
  const token = await readSession();
  if (!token) redirect("/work/sign-in");
  if (peek(token).aal !== "aal2") redirect("/work/second-step");
  return token;
}

/** For a private page. Something that is not yours looks the same as something that is not there. */
export async function load<T>(path: string): Promise<T> {
  const token = await workToken();
  try {
    return await callApi<T>(path, { token });
  } catch (error) {
    const refusal = follow(error);
    if (refusal.code === "FORBIDDEN" || refusal.code === "VALIDATION_ERROR") notFound();
    throw refusal;
  }
}

/** Like `load`, for a part of a page that may be missing or switched off. */
export async function loadIfAllowed<T>(path: string): Promise<T | null> {
  const token = await workToken();
  try {
    return await callApi<T>(path, { token });
  } catch (error) {
    const refusal = follow(error);
    if (refusal.code === "FORBIDDEN" || refusal.code === "FEATURE_DISABLED") return null;
    throw refusal;
  }
}

export interface FormState {
  problem?: string;
  fields?: string[];
  done?: string;
}

/** Runs a form's command. Returns what to show, or null when it worked. */
export async function send<T>(path: string, form: FormData, body?: object, method: "POST" | "PUT" = "POST"): Promise<{ refused: FormState } | { answer: T }> {
  const token = await workToken();
  try {
    return { answer: await callApi<T>(path, { method, token, key: String(form.get("command") ?? ""), ...(body ? { body } : {}) }) };
  } catch (error) {
    const refusal = follow(error);
    return { refused: { problem: refusal.message, fields: refusal.fields } };
  }
}
