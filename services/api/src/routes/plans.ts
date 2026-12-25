import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { type Guard, Id, parse } from "../http.js";

/** Limits and paid seats. Payments themselves come only from an approved provider's adapter. */
export function planRoutes(app: FastifyInstance, guard: Guard) {
  app.get("/v1/plan", (request) =>
    guard.read(request, async (q) => (await q.one<{ plan: object }>("select hp.my_plan() as plan")).plan));
  app.post("/v1/plan/seats/:id/offer", async (request, reply) => {
    guard.requireFlag("subscriptions");
    const { id } = parse(Id, request.params);
    const { account_id } = parse(z.strictObject({ account_id: z.uuid() }), request.body);
    await guard.command(request, (q) => q.rows("select hp.offer_seat($1, $2)", [id, account_id]), { fresh: true });
    return reply.status(204).send();
  });
  app.post("/v1/plan/seats/:id/answer", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { accept } = parse(z.strictObject({ accept: z.boolean() }), request.body);
    if (accept) guard.requireFlag("subscriptions");
    await guard.command(request, (q) => q.rows("select hp.answer_seat($1, $2)", [id, accept]));
    return reply.status(204).send();
  });
}
