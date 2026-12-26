import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { AssistantProvider } from "@herpages/assistance";
import type { FeatureFlagName } from "@herpages/contracts";
import type { FeatureGate } from "@herpages/policy";
import type { Query, ServiceDatabase } from "@herpages/service-db";
import { z } from "zod";
import type { TokenVerifier, VerifiedSignIn } from "./auth.js";
import { type ProofContext, verifyDeviceProof } from "./device-proof.js";
import { ApiError } from "./errors.js";
import type { FieldCrypto } from "./field-crypto.js";
import type { ObjectStore } from "./object-store.js";

export type Flags = Readonly<Partial<Record<FeatureFlagName, FeatureGate>>>;

export interface Services {
  db: ServiceDatabase;
  verifyToken: TokenVerifier;
  flags: Flags;
  fields: FieldCrypto;
  /** Not set until private storage is connected. */
  objects?: ObjectStore;
  /** Not set until the owner has approved a supplier. */
  assistant?: AssistantProvider;
  /** Lets the website say which visitor it is asking for. Without it, its own address counts. */
  websiteKey?: string;
}

export interface Device {
  id: string;
  principal: string;
}

export interface SignInNeeds {
  fresh?: boolean;
  /** Work done for other people: editing, verifying, managing members, reading applications. */
  strong?: boolean;
}

/** Sensitive steps need a sign-in this recent, not just a token that still works. */
const FRESH_SIGN_IN_MS = 10 * 60_000;

export const Id = z.object({ id: z.uuid() });

/** For the few addresses that anyone may ask, signed in or not. All others ask who is asking first. */
export const OPEN = { config: { open: true } } as const;

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  // Which fields, never what was in them.
  const fields = [...new Set(result.error.issues.map((i) => i.path.join(".")).filter(Boolean))];
  throw new ApiError("VALIDATION_ERROR", { fields: fields.slice(0, 20) });
}

const digest = (text: string) => createHash("sha256").update(text).digest();
const sameText = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

/**
 * Mobile networks put hundreds of phones behind one address, so a limit per address may only
 * stop a machine and never a busy evening. What a single person may do is limited per account.
 */
export const PER_ADDRESS = { publicReads: 1200, openings: 120 } as const;

export class Guard {
  // Rate buckets are keyed by a digest that changes with every restart.
  readonly #pepper = randomBytes(32);
  readonly #signIns = new WeakMap<FastifyRequest, Promise<VerifiedSignIn>>();
  readonly services: Services;

  constructor(services: Services) {
    this.services = services;
  }

  requireFlag(name: FeatureFlagName): void {
    if (this.services.flags[name]?.enabled !== true) throw new ApiError("FEATURE_DISABLED");
  }

  /** Whose requests are counted together. Only the website may name somebody other than the caller. */
  visitor(request: FastifyRequest): string {
    const { "x-website-key": key, "x-visitor": visitor } = request.headers;
    const expected = this.services.websiteKey;
    if (expected && typeof key === "string" && typeof visitor === "string" && visitor.length <= 64 && sameText(key, expected)) {
      return visitor;
    }
    return request.ip;
  }

  async limit(kind: string, who: string, allowed: number, seconds = 60): Promise<void> {
    const bucket = `${kind}:${createHmac("sha256", this.#pepper).update(who).digest("base64url")}`;
    const { ok } = await this.services.db.asPublic((q) =>
      q.one<{ ok: boolean }>("select hp.take_slot($1, $2, $3) as ok", [bucket, allowed, seconds]),
    );
    if (!ok) throw new ApiError("RATE_LIMITED", { retryAfterSeconds: seconds });
  }

  /** Who signed in. Worked out once for each request, however often it is asked. */
  verified(request: FastifyRequest): Promise<VerifiedSignIn> {
    let signIn = this.#signIns.get(request);
    if (!signIn) {
      const header = request.headers.authorization;
      const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
      signIn = !token || token.length > 8192 ? Promise.reject(new ApiError("UNAUTHENTICATED")) : this.services.verifyToken(token);
      // Whoever asks first hears about a refusal. Nobody else has to, and Node must not take it for an oversight.
      signIn.catch(() => undefined);
      this.#signIns.set(request, signIn);
    }
    return signIn;
  }

  /** The signed-in account, checked against the database on every request. */
  async principal(request: FastifyRequest, options: SignInNeeds = {}): Promise<string> {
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
    if (options.strong && !signIn.twoSteps) throw new ApiError("SECOND_STEP_REQUIRED");
    await this.limit("person", state.principal_id, 240);
    return state.principal_id;
  }

  // ---------------------------------------------------------- phones
  proofHeader(request: FastifyRequest): string {
    const proof = request.headers["dpop"];
    if (typeof proof !== "string" || proof.length > 4096) throw new ApiError("FORBIDDEN");
    return proof;
  }

  proofContext(request: FastifyRequest): ProofContext {
    return {
      method: request.method,
      path: request.url.split("?")[0] ?? "",
      accessToken: request.headers.authorization?.slice(7) ?? "",
    };
  }

  /** Each signed proof works once, so a copied request cannot be sent again. */
  async useProof(proofId: string): Promise<void> {
    const { fresh } = await this.services.db.asPublic((q) =>
      q.one<{ fresh: boolean }>("select hp.use_proof($1) as fresh", [proofId]));
    if (!fresh) throw new ApiError("FORBIDDEN");
  }

  /** The approved phone that signed this request. */
  async device(request: FastifyRequest): Promise<Device> {
    const principal = await this.principal(request);
    const id = z.uuid().safeParse(request.headers["x-device-id"]);
    if (!id.success) throw new ApiError("FORBIDDEN");
    const { key } = await this.services.db.asUser(principal, (q) =>
      q.one<{ key: string | null }>("select hp.device_signing_key($1) as key", [id.data]));
    if (!key) throw new ApiError("FORBIDDEN");
    await this.useProof(await verifyDeviceProof(this.proofHeader(request), key, this.proofContext(request)));
    return { id: id.data, principal };
  }

  async deviceRead<T>(request: FastifyRequest, work: (q: Query) => Promise<T>): Promise<T> {
    const device = await this.device(request);
    return this.services.db.asUser(device.principal, work, device.id);
  }

  async deviceCommand<T>(request: FastifyRequest, work: (q: Query) => Promise<T>, claimedId?: string, known?: Device): Promise<T> {
    const device = known ?? (await this.device(request));
    if (claimedId !== undefined && claimedId !== device.id) throw new ApiError("FORBIDDEN");
    return this.command(request, work, { device });
  }

  async read<T>(request: FastifyRequest, work: (q: Query, me: string) => Promise<T>, options?: SignInNeeds): Promise<T> {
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
    options?: SignInNeeds & { device?: Device },
  ): Promise<T> {
    const key = request.headers["idempotency-key"];
    if (typeof key !== "string" || key.length < 8 || key.length > 128) {
      throw new ApiError("VALIDATION_ERROR", { fields: ["Idempotency-Key"] });
    }
    const me = options?.device?.principal ?? (await this.principal(request, options));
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
    }, options?.device?.id);
  }
}

export function accepted(reply: FastifyReply, requestId: string) {
  return reply.status(202).send({ request_id: requestId, state: "accepted" });
}
