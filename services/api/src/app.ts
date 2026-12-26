import { randomUUID } from "node:crypto";
import { ServiceError } from "@herpages/service-db";
import Fastify, { LogController, type FastifyReply, type FastifyServerOptions } from "fastify";
import { ApiError } from "./errors.js";
import { Guard, type Services } from "./http.js";
import { accountRoutes } from "./routes/account.js";
import { assistanceRoutes } from "./routes/assistance.js";
import { backupRoutes } from "./routes/backup.js";
import { activityRoutes } from "./routes/activities.js";
import { catalogRoutes } from "./routes/catalog.js";
import { communityRoutes } from "./routes/community.js";
import { consentRoutes } from "./routes/consent.js";
import { healthRoutes } from "./routes/health.js";
import { operationsRoutes } from "./routes/operations.js";
import { organizationRoutes } from "./routes/organizations.js";
import { planRoutes } from "./routes/plans.js";
import { privacyRoutes } from "./routes/privacy.js";
import { safetyRoutes } from "./routes/safety.js";

declare module "fastify" {
  interface FastifyContextConfig {
    /** Anyone may ask here, signed in or not. Every other address asks who is asking before it reads what was sent. */
    open?: boolean;
  }
}

/** On every answer, whoever gives it: the service, or the framework for an address it gives up on. */
const ALWAYS = {
  "x-content-type-options": "nosniff",
  "cache-control": "no-store",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
} as const;

export interface AppOptions {
  trustedProxies?: number;
  /** Where log lines go. Off in tests unless a test inspects them. */
  logTo?: { write(line: string): void } | false;
}

export function buildApp(services: Services, options: AppOptions = {}) {
  const logger: FastifyServerOptions["logger"] =
    options.logTo === false ? false : { level: "info", ...(options.logTo ? { stream: options.logTo } : {}) };
  const app = Fastify({
    logger,
    // The built-in request log has addresses and full paths. The line below replaces it.
    logController: new LogController({ disableRequestLogging: true }),
    trustProxy: (_address, hop) => hop < (options.trustedProxies ?? 0),
    bodyLimit: 64 * 1024,
    genReqId: () => randomUUID(),
    requestTimeout: 30_000,
    // An address that is broken or far too long never reaches a route or a hook. Left to itself the framework
    // would answer in its own words, repeat the address, and leave out every header below.
    frameworkErrors: (_error, request, reply) => {
      const refusal = new ApiError("VALIDATION_ERROR");
      request.log.info({ method: request.method, route: "unknown", status: refusal.status });
      void (reply as unknown as FastifyReply).headers({ "x-request-id": request.id, ...ALWAYS }).status(refusal.status)
        .send({ code: refusal.code, message: refusal.message, request_id: request.id });
    },
  });
  const guard = new Guard(services);

  app.addHook("onRequest", async (request, reply) => {
    reply.headers({ "x-request-id": request.id, ...ALWAYS });
    // Who is asking comes before what was sent: without a sign-in nothing is read, compared or counted.
    if (!request.is404 && request.routeOptions.config.open !== true) await guard.verified(request);
  });

  // Enough to run the service, nothing about the person: no address, id, header or body.
  app.addHook("onResponse", async (request, reply) => {
    request.log.info({
      method: request.method,
      route: request.routeOptions.url ?? "unknown",
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime),
    });
  });

  app.setErrorHandler((error: Error & { statusCode?: number; code?: string }, request, reply) => {
    let known: ApiError;
    if (error instanceof ApiError) known = error;
    else if (error instanceof ServiceError) known = new ApiError(error.code);
    else if (error.statusCode !== undefined && error.statusCode >= 400 && error.statusCode < 500) {
      known = new ApiError("VALIDATION_ERROR");
    } else {
      // The message could quote data, so only its kind is written down.
      request.log.error({ kind: error.name, code: error.code, route: request.routeOptions.url });
      known = new ApiError("DEPENDENCY_UNAVAILABLE");
    }
    // A failed answer must never be kept by a shared cache, even on a public route.
    reply.header("cache-control", "no-store");
    if (known.retryAfterSeconds) reply.header("retry-after", known.retryAfterSeconds);
    return reply.status(known.status).send({
      code: known.code,
      message: known.message,
      request_id: request.id,
      ...(known.retryAfterSeconds ? { retry_after_seconds: known.retryAfterSeconds } : {}),
      ...(known.fields?.length ? { fields: known.fields } : {}),
    });
  });

  app.setNotFoundHandler((request, reply) =>
    reply.status(404).send({ code: "FORBIDDEN", message: "This is not available to you.", request_id: request.id }));

  for (const routes of [healthRoutes, accountRoutes, consentRoutes, catalogRoutes, activityRoutes, organizationRoutes, privacyRoutes, backupRoutes,
    communityRoutes, safetyRoutes, planRoutes, assistanceRoutes, operationsRoutes]) {
    routes(app, guard);
  }
  return app;
}
