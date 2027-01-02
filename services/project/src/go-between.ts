import { createServer } from "node:http";
import { PleaseFix, type OwnerSettings } from "./settings.js";
import { supabase } from "./supabase.js";

export const SIGN_IN_PORT = 3002;

/** Addresses nobody can own (RFC 2606). Made-up people have these and no others. */
export const madeUpAddress = (email: string) => /^[^\s@]+@example\.(com|org|net)$/i.test(email);

/** Where the app and the website sign in when the go-between stands in front of the project. */
export const throughGoBetween = (port = SIGN_IN_PORT) => `http://127.0.0.1:${port}`;

/**
 * Stands between the app and the project's sign-in service, on this computer only and only for a
 * project of made-up people. Supabase's own email reaches the owner's team alone and refuses a
 * made-up address, so "send me a code" is answered here: the code is made with the project's
 * secret key, as "pnpm project:person" does it, and said in this window. No email leaves. Every
 * other call goes on to the project as it came, so the code is checked by the project itself.
 */
export async function goBetween(say: (line: string) => void, owner: OwnerSettings, port = SIGN_IN_PORT) {
  if (!owner.madeUpOnly) throw new PleaseFix("Codes are handed out on this computer only for a project of made-up people.");
  const project = supabase(owner);
  const server = createServer(async (request, response) => {
    const answer = (status: number, value: object) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      const body = Buffer.concat(chunks);
      const url = request.url ?? "/";
      if (!url.startsWith("/auth/v1/")) return answer(404, { msg: "Only signing in goes through here." });

      if (request.method === "POST" && url.split("?")[0] === "/auth/v1/otp") {
        if (request.headers.apikey !== owner.publishableKey) return answer(401, { msg: "Invalid API key" });
        let email = "";
        try { email = String((JSON.parse(body.toString()) as { email?: unknown }).email ?? "").trim().toLowerCase(); } catch { /* Answered below. */ }
        if (!madeUpAddress(email)) {
          return answer(400, { error_code: "email_address_invalid", msg: "Only a made-up address ending in @example.com can sign in to this project." });
        }
        const { code } = await project.signIn(email);
        say(`Code for ${email}: ${code}`);
        return answer(200, {});
      }

      const headers = Object.fromEntries(["apikey", "authorization", "content-type"].flatMap((name) => {
        const value = request.headers[name];
        return typeof value === "string" ? [[name, value]] : [];
      }));
      const passed = await fetch(`${owner.supabaseUrl}${url}`, {
        method: request.method ?? "GET", headers, ...(body.length ? { body } : {}), signal: AbortSignal.timeout(20_000),
      });
      const kind = passed.headers.get("content-type");
      response.writeHead(passed.status, kind ? { "content-type": kind } : {}).end(Buffer.from(await passed.arrayBuffer()));
    } catch {
      if (!response.headersSent) answer(502, { msg: "The sign-in service did not answer." });
      else response.end();
    }
  });
  await new Promise<void>((ready, failed) => {
    server.once("error", failed);
    server.listen(port, "127.0.0.1", ready);
  });
  return {
    stop: () => new Promise<void>((done) => {
      server.close(() => done());
      server.closeAllConnections();
    }),
  };
}
