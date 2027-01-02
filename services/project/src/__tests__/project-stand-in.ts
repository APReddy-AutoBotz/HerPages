import { randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { decodeJwt, exportJWK, generateKeyPair, SignJWT } from "jose";

/** Answers like the parts of a Supabase project that the commands use. What is wrong with it can be set. */
export async function startProjectStandIn() {
  const state = {
    emailSignIn: true, signUpClosed: false, sharedSecret: false, tablesOpen: false, publicFiles: false, codesAskedOfTheProject: 0,
    /** What an authenticator shows for a secret. The test gives the real sum, so that the stand-in does not mark its own homework. */
    authenticatorCode: (_secret: string): string => "",
    bucket: null as null | { id: string; name: string; public: boolean; file_size_limit: number },
  };
  const users = new Map<string, { id: string; code?: string | undefined; factor?: { id: string; secret: string; challenge?: string } }>();
  const files = new Map<string, Buffer>();
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "one", alg: "ES256", use: "sig" };
  let origin = "";

  async function token(id: string, secondStep = false) {
    const amr = [...(secondStep ? [{ method: "totp", timestamp: Math.floor(Date.now() / 1000) }] : []), { method: "otp", timestamp: Math.floor(Date.now() / 1000) }];
    const jwt = new SignJWT({ role: "authenticated", is_anonymous: false, aal: secondStep ? "aal2" : "aal1", amr })
      .setSubject(id).setIssuer(`${origin}/auth/v1`).setAudience("authenticated").setIssuedAt().setExpirationTime("1h");
    return state.sharedSecret
      ? jwt.setProtectedHeader({ alg: "HS256" }).sign(Buffer.alloc(32, 1))
      : jwt.setProtectedHeader({ alg: "ES256", kid: "one" }).sign(privateKey);
  }

  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks);
    const url = new URL(request.url ?? "/", origin);
    const path = url.pathname;
    const answer = (status: number, value?: object) => response.writeHead(status, { "content-type": "application/json" }).end(value && JSON.stringify(value));
    const { apikey } = request.headers;
    // The real gateway refuses the newer kind of key as a bearer token.
    if (String(request.headers.authorization).startsWith("Bearer sb_")) return answer(401, { message: "Invalid JWT" });

    if (path.startsWith("/storage/v1/s3/")) {
      const signed = url.searchParams.get("X-Amz-Credential") ?? request.headers.authorization ?? "";
      if (!signed.includes("made-up-storage-key") || !signed.includes("/ap-south-1/s3/")) return answer(403);
      const [bucket, ...rest] = path.slice("/storage/v1/s3/".length).split("/");
      const key = rest.join("/");
      if (bucket !== state.bucket?.id) return answer(404);
      if (request.method === "PUT") { files.set(key, raw); return void response.writeHead(200).end(); }
      if (request.method === "DELETE") { files.delete(key); return void response.writeHead(204).end(); }
      const file = files.get(key);
      return void (file ? response.writeHead(200).end(file) : response.writeHead(404).end());
    }
    if (path.startsWith("/storage/v1/object/")) {
      const file = [...files].find(([key]) => path.endsWith(key))?.[1];
      return void (state.publicFiles && file ? response.end(file) : answer(400, { error: "not_found" }));
    }
    if (path === "/auth/v1/.well-known/jwks.json") return answer(200, { keys: state.sharedSecret ? [] : [jwk] });
    const admin = apikey === "sb_secret_made_up_for_tests";
    if (!admin && apikey !== "sb_publishable_made_up") return answer(401, { message: "Invalid API key" });
    const body = raw.length ? JSON.parse(raw.toString()) : {};

    if (path === "/rest/v1/principals") return state.tablesOpen ? answer(200, []) : answer(406, { code: "PGRST106" });
    if (path === "/auth/v1/settings") return answer(200, { external: { email: state.emailSignIn, anonymous_users: false }, disable_signup: state.signUpClosed });
    if (path === "/auth/v1/verify") {
      const user = users.get(body.email);
      if (!user?.code || user.code !== body.token) return answer(403, { error_code: "otp_expired" });
      delete user.code;
      return answer(200, { access_token: await token(user.id), token_type: "bearer" });
    }
    // The second step, as the sign-in service does it: an authenticator is added, asked for and its code checked.
    if (path.startsWith("/auth/v1/factors")) {
      const signedIn = decodeJwt(String(request.headers.authorization).slice("Bearer ".length)).sub;
      const user = [...users.values()].find((one) => one.id === signedIn);
      if (!user) return answer(401, { message: "Invalid JWT" });
      const [, , , , factor, action] = path.split("/");
      if (!factor) {
        user.factor = { id: randomUUID(), secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP" };
        return answer(200, { id: user.factor.id, type: "totp", totp: { secret: user.factor.secret, qr_code: "", uri: "" } });
      }
      if (factor !== user.factor?.id) return answer(404, { error_code: "mfa_factor_not_found" });
      if (action === "challenge") return answer(200, { id: (user.factor.challenge = randomUUID()) });
      if (action === "verify" && body.challenge_id === user.factor.challenge && body.code === state.authenticatorCode(user.factor.secret)) {
        return answer(200, { access_token: await token(user.id, true), token_type: "bearer" });
      }
      return answer(422, { error_code: "mfa_verification_failed" });
    }
    // The project's own email: it refuses an address nobody can own, as the real one was seen to do.
    if (path === "/auth/v1/otp") {
      state.codesAskedOfTheProject += 1;
      return answer(400, { code: 400, error_code: "email_address_invalid", msg: `Email address "${body.email}" is invalid` });
    }
    if (!admin) return answer(403);
    if (path.startsWith("/auth/v1/admin/users/") && request.method === "GET") {
      return [...users.values()].some((user) => path.endsWith(user.id)) ? answer(200, {}) : answer(404, {});
    }
    if (path === "/auth/v1/admin/generate_link") {
      const user = users.get(body.email) ?? { id: randomUUID() };
      user.code = String(randomInt(1_000_000)).padStart(6, "0");
      users.set(body.email, user);
      return answer(200, { id: user.id, email: body.email, email_otp: user.code, verification_type: "magiclink" });
    }
    if (path.startsWith("/auth/v1/admin/users/") && request.method === "DELETE") {
      const found = [...users].find(([, user]) => path.endsWith(user.id));
      if (found) users.delete(found[0]);
      return answer(found ? 200 : 404, {});
    }
    if (path === "/storage/v1/bucket" && request.method === "POST") { state.bucket = body; return answer(200, { name: body.name }); }
    if (state.bucket && path === `/storage/v1/bucket/${state.bucket.id}`) {
      if (request.method === "PUT") Object.assign(state.bucket, body);
      return answer(200, state.bucket);
    }
    answer(404, { error: "Bucket not found" });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { origin, state, users, files, stop: () => new Promise((done) => server.close(done)) };
}
