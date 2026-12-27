import { type NextRequest, NextResponse } from "next/server";
import { ACCESS, cookieOptions, peek, RENEW, renew } from "./server/session";

const development = process.env.NODE_ENV === "development";

/** Files that are the same for everyone: the website's own program, lettering and pictures. */
const FILES = /^\/(_next\/static|_next\/image|icon\.png)/;

/** Security headers for every page, and a renewed sign-in for the private ones. */
export async function proxy(request: NextRequest) {
  // People read pages and send forms. Any other way of asking is refused here, in one sentence,
  // before the framework tries to make sense of it: left alone it answers some of them with a failure.
  // (TRACE never gets this far. The framework cannot read one and fails by itself, sending nothing back.)
  const files = FILES.test(request.nextUrl.pathname);
  const allowed = files ? ["GET", "HEAD"] : ["GET", "HEAD", "POST"];
  if (!allowed.includes(request.method)) return new NextResponse(null, { status: 405, headers: { allow: allowed.join(", ") } });
  if (files) return NextResponse.next();
  // A form is sent from the page it stands on. One that comes from a page of another website is refused,
  // even with her sign-in on it. (The framework refuses it too, but as a failure of its own.)
  if (request.method === "POST" && fromElsewhere(request)) return new NextResponse(null, { status: 403 });

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${development ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const isPrivate = request.nextUrl.pathname.startsWith("/work");
  const session = isPrivate ? await renewIfNeeded(request) : null;

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  response.headers.set("x-content-type-options", "nosniff");
  response.headers.set("referrer-policy", isPrivate ? "no-referrer" : "strict-origin-when-cross-origin");
  response.headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  response.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  if (isPrivate) response.headers.set("cache-control", "private, no-store");
  for (const [name, value] of session ?? []) {
    response.cookies.set(name, value, value ? cookieOptions() : { ...cookieOptions(), maxAge: 0 });
  }
  return response;
}

/** A browser always says which website a form comes from when it is sent across websites. */
function fromElsewhere(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  const here = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host");
  try {
    return new URL(origin).host !== here;
  } catch {
    return true;
  }
}

async function renewIfNeeded(request: NextRequest): Promise<[string, string][] | null> {
  const refresh = request.cookies.get(RENEW)?.value;
  if (!refresh) return null;
  const { exp = 0 } = peek(request.cookies.get(ACCESS)?.value ?? "");
  if (exp * 1000 - Date.now() > 60_000) return null;
  const tokens = await renew(refresh).catch(() => null);
  const next: [string, string][] = [[ACCESS, tokens?.access_token ?? ""], [RENEW, tokens?.refresh_token ?? ""]];
  // The page being made now has to see the new sign-in as well.
  for (const [name, value] of next) value ? request.cookies.set(name, value) : request.cookies.delete(name);
  return next;
}

export const config = { matcher: ["/(.*)"] };
