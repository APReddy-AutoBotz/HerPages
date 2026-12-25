import { createHash, createHmac, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FeatureFlagName } from "@herpages/contracts";
import type { FeatureGate } from "@herpages/policy";
import type { Query, ServiceDatabase } from "@herpages/service-db";
import { z } from "zod";
import type { TokenVerifier } from "./auth.js";
import { ApiError } from "./errors.js";
import type { FieldCrypto } from "./field-crypto.js";

export type Flags = Readonly<Partial<Record<FeatureFlagName, FeatureGate>>>;

export interface Services {
  db: ServiceDatabase;
  verifyToken: TokenVerifier;
  flags: Flags;
  fields: FieldCrypto;
}

/** Sensitive steps need a sign-in this recent, not just a token that still works. */
const FRESH_SIGN_IN_MS = 10 * 60_000;

export const Id = z.object({ id: z.uuid() });

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  // Which fields, never what was in them.
  const fields = [...new Set(result.error.issues.map((i) => i.path.join(".")).filter(Boolean))];
  throw new ApiError("VALIDATION_ERROR", { fields: fields.slice(0, 20) });
}

export class Guard {
  // Rate buckets are keyed by a digest that changes with every restart.
  readonly #pepper = randomBytes(32);
  readonly services: Services;

  constructor(services: Services) {
    this.services = services;
  }

  requireFlag(name: FeatureFlagName): void {
    if (this.services.flags[name]?.enabled !== true) throw new ApiError("FEATURE_DISABLED");
  }

  async limit(kind: string, who: string, allowed: number, seconds = 60): Promise<void> {
    const bucket = `${kind}:${createHmac("sha256", this.#pepper).update(who).digest("base64url")}`;
    const { ok } = await this.services.db.asPublic((q) =>
      q.one<{ ok: boolean }>("select hp.take_slot($1, $2, $3) as ok", [bucket, allowed, seconds]),
    );
    if (!ok) throw new ApiError("RATE_LIMITED", { retryAfterSeconds: seconds });
  }

  async verified(request: FastifyRequest) {
    const header = request.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token || token.length > 8192) throw new ApiError("UNAUTHENTICATED");
    return this.services.verifyToken(token);
  }

  /** The signed-in account, checked against the database on every request. */
  async principal(request: FastifyRequest, options: { fresh?: boolean } = {}): Promise<string> {
    const signIn = await this.verified(request);
    const [state] = await this.services.db.asPublic((q) =>
      q.rows<{ principal_id: string; account_status: string; stale: boolean }>(
        `select principal_id, account_status, $2::timestamptz < tokens_valid_after as stale
         from hp.session_state($1)`,
        [signIn.authUserId, signIn.signedInAt.toISOString()],
      ),
    );
    if (!state) throw new ApiError("FORBIDDEN", { message: "Open an account first." });
    if (state.stale || state.account_status !== "active") throw new ApiError("UNAUTHENTICATED");
    if (options.fresh && Date.now() - signIn.signedInAt.getTime() > FRESH_SIGN_IN_MS) {
      throw new ApiError("UNAUTHENTICATED", { message: "Sign in again to continue." });
    }
    await this.limit("person", state.principal_id, 240);
    return state.principal_id;
  }

  async read<T>(request: FastifyRequest, work: (q: Query, me: string) => Promise<T>, options?: { fresh?: boolean }): Promise<T> {
    const me = await this.principal(request, options);
    return this.services.db.asUser(me, (q) => work(q, me));
  }

  /**
   * Runs a command once per Idempotency-Key. The key, the change, its audit line and its
   * event are one transaction, so a retry after a lost reply returns the first answer.
   */
  async command<T>(
    request: FastifyRequest,
    work: (q: Query, me: string) => Promise<T>,
    options?: { fresh?: boolean },
  ): Promise<T> {
    const key = request.headers["idempotency-key"];
    if (typeof key !== "string" || key.length < 8 || key.length > 128) {
      throw new ApiError("VALIDATION_ERROR", { fields: ["Idempotency-Key"] });
    }
    const me = await this.principal(request, options);
    await this.limit("command", me, 60);
    const route = `${request.method} ${request.routeOptions.url ?? ""}`;
    const digest = createHash("sha256")
      .update(JSON.stringify([request.url, request.body ?? null]))
      .digest("hex");
    return this.services.db.asUser(me, async (q) => {
      const { earlier } = await q.one<{ earlier: { answer: T } | null }>(
        "select hp.begin_command($1, $2, $3) as earlier", [route, key, digest]);
      if (earlier) return earlier.answer;
      const answer = (await work(q, me)) ?? null;
      await q.rows("select hp.finish_command($1, $2, $3)", [route, key, JSON.stringify({ answer })]);
      return answer as T;
    });
  }
}

export function accepted(reply: FastifyReply, requestId: string) {
  return reply.status(202).send({ request_id: requestId, state: "accepted" });
}
