import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { type Guard, parse } from "../http.js";

const STRONG = { strong: true } as const;

/** Counts and switches for the person on duty. It can stop two things and start nothing. */
export function operationsRoutes(app: FastifyInstance, guard: Guard) {
  app.get("/v1/operations", (request) =>
    guard.read(request, async (q) => {
      const { overview } = await q.one<{ overview: object }>("select hp.operations_overview() as overview");
      const { flags, objects, assistant } = guard.services;
      return {
        ...overview,
        switches: Object.entries(flags).map(([name, flag]) => ({ name, on: flag?.enabled === true, gate: flag?.gate ?? "unknown" })),
        connected: { backup_storage: Boolean(objects), ai_supplier: assistant ? assistant.name : null },
      };
    }, STRONG));

  app.post("/v1/operations/stop", async (request, reply) => {
    const { feature, reason } = parse(z.strictObject({
      feature: z.enum(["circles", "assistance"]),
      reason: z.enum(["harm_reported", "too_few_moderators", "supplier_change", "cost", "incident"]),
    }), request.body);
    await guard.command(request, (q) => q.rows("select hp.stop_for_safety($1, $2)", [feature, reason]), STRONG);
    return reply.status(204).send();
  });
}
