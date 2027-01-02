import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from "jose";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** The code an authenticator app shows (RFC 6238). */
export function authenticatorCode(secret: string, at = Date.now()): string {
  const bits = [...secret].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hash = createHmac("sha1", key).update(counter).digest();
  const offset = hash.at(-1)! & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

interface User { id: string; email: string; code?: string; factors: { id: string; factor_type: "totp"; status: "verified" | "unverified"; secret: string }[] }

/**
 * Plays the part of the sign-in service on this computer only. Made for the demo and the
 * tests: it accepts any address, sends no email and prints the code instead.
 */
export async function startSignInStandIn(port: number, onCode: (email: string, code: string) => void, tokenSeconds = 3600) {
  const issuer = `http://127.0.0.1:${port}/auth/v1`;
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "local", alg: "ES256", use: "sig" };
  const users = new Map<string, User>();
  const refresh = new Map<string, { user: User; aal: string; amr: object[] }>();

  function userFor(email: string): User {
    const found = users.get(email) ?? { id: randomUUID(), email, factors: [] };
    users.set(email, found);
    return found;
  }
  async function session(user: User, aal: string, amr: object[]) {
    const refresh_token = randomBytes(12).toString("hex");
    refresh.set(refresh_token, { user, aal, amr });
    const access_token = await new SignJWT({ role: "authenticated", is_anonymous: false, aal, amr, session_id: randomUUID() })
      .setProtectedHeader({ alg: "ES256", kid: "local" }).setSubject(user.id).setIssuer(issuer).setAudience("authenticated")
      .setIssuedAt().setExpirationTime(`${tokenSeconds}s`).sign(privateKey);
    return { access_token, refresh_token, token_type: "bearer", expires_in: tokenSeconds };
  }
  const now = (method: string) => ({ method, timestamp: Math.floor(Date.now() / 1000) });

  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    const answer = (status: number, value?: object) => response.writeHead(status, { "content-type": "application/json" }).end(value && JSON.stringify(value));
    const url = new URL(request.url ?? "/", issuer);
    const path = url.pathname.replace("/auth/v1", "");
    if (path === "/.well-known/jwks.json") return answer(200, { keys: [jwk] });
    if (request.headers.apikey !== "local-publishable-key") return answer(401, { msg: "no key" });

    if (path === "/otp") {
      // As the real one does for an address it will not send to.
      if (String(body.email).endsWith("@refused.example")) return answer(400, { error_code: "email_address_invalid" });
      const user = userFor(body.email);
      user.code = String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0");
      onCode(user.email, user.code);
      return answer(200, {});
    }
    if (path === "/verify") {
      const user = users.get(body.email);
      if (!user?.code || user.code !== body.token || body.type !== "email") return answer(403, { error_code: "otp_expired" });
      delete user.code;
      return answer(200, await session(user, "aal1", [now("otp")]));
    }
    if (path === "/token" && url.searchParams.get("grant_type") === "refresh_token") {
      const kept = refresh.get(body.refresh_token);
      if (!kept) return answer(400, { error_code: "refresh_token_not_found" });
      refresh.delete(body.refresh_token);
      return answer(200, await session(kept.user, kept.aal, [...kept.amr, now("token_refresh")]));
    }

    const claims = await jwtVerify((request.headers.authorization ?? "").slice(7), publicKey).then((r) => r.payload, () => null);
    const user = [...users.values()].find((u) => u.id === claims?.sub);
    if (!claims || !user) return answer(401, { msg: "bad token" });
    if (path === "/logout") {
      for (const [token, kept] of refresh) if (kept.user === user) refresh.delete(token);
      return answer(204);
    }
    if (path === "/user") return answer(200, { id: user.id, factors: user.factors.map(({ secret: _, ...f }) => f) });
    if (path === "/factors") {
      const secret = [...randomBytes(32)].map((b) => ALPHABET[b % 32]).join("");
      const factor = { id: randomUUID(), factor_type: "totp" as const, status: "unverified" as const, secret };
      user.factors.push(factor);
      return answer(200, { id: factor.id, type: "totp", totp: { secret, uri: "", qr_code: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M1 1h3v3H1zM5 1h3v3H5zM1 5h3v3H1zM5 5h1v1H5zM7 7h1v1H7z"/></svg>' } });
    }
    const [, , id, action] = path.split("/");
    const factor = user.factors.find((f) => f.id === id);
    if (!factor) return answer(404, { msg: "no factor" });
    if (request.method === "DELETE") {
      user.factors = user.factors.filter((f) => f !== factor);
      return answer(200, { id });
    }
    if (action === "challenge") return answer(200, { id: randomUUID(), type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
    if (action === "verify") {
      if (![0, -30_000].some((d) => authenticatorCode(factor.secret, Date.now() + d) === body.code)) return answer(422, { error_code: "mfa_verification_failed" });
      factor.status = "verified";
      return answer(200, await session(user, "aal2", [...(claims.amr as object[]), now("totp")]));
    }
    answer(404, { msg: "not found" });
  });
  await new Promise<void>((ready) => server.listen(port, "127.0.0.1", ready));
  return { url: `http://127.0.0.1:${port}`, userFor, stop: () => new Promise((done) => server.close(done)) };
}
