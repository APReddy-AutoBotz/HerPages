import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { type Guard, Id, parse } from "../http.js";

/** Check-ins with trusted people. Ending something always works; starting needs the switch. */
export function safetyRoutes(app: FastifyInstance, guard: Guard) {
  app.get("/v1/safety/contacts", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows(`select id, state, owner_id = hp.principal_id() as yours, created_at from hp.safety_contacts
        where state <> 'ended' order by created_at limit 100`),
    })));
  app.post("/v1/safety/contacts", async (request, reply) => {
    guard.requireFlag("adult_safety_sessions");
    const { account_id } = parse(z.strictObject({ account_id: z.uuid() }), request.body);
    return reply.status(201).send(await guard.command(request, (q) => q.one("select hp.invite_safety_contact($1) as id", [account_id])));
  });
  app.post("/v1/safety/contacts/:id/answer", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { accept } = parse(z.strictObject({ accept: z.boolean() }), request.body);
    if (accept) guard.requireFlag("adult_safety_sessions");
    await guard.command(request, (q) => q.rows("select hp.answer_safety_contact($1, $2)", [id, accept]));
    return reply.status(204).send();
  });

  app.get("/v1/safety/session", (request) =>
    guard.read(request, async (q) => ({ session: (await q.one<{ s: object | null }>("select hp.my_safety_session() as s")).s })));
  app.post("/v1/safety/sessions", async (request, reply) => {
    guard.requireFlag("adult_safety_sessions");
    const body = parse(z.strictObject({
      contacts: z.array(z.uuid()).min(1).max(5),
      minutes: z.number().int().min(10).max(720),
      check_in_every_minutes: z.number().int().min(10).max(240),
      share_position: z.boolean(),
    }), request.body);
    return reply.status(201).send(await guard.command(request, (q) => q.one("select hp.start_safety_session($1, $2, $3, $4) as id",
      [[...new Set(body.contacts)], body.minutes, body.check_in_every_minutes, body.share_position])));
  });
  app.post("/v1/safety/sessions/:id/check-in", (request) => {
    const { id } = parse(Id, request.params);
    return guard.command(request, (q) => q.one("select hp.check_in($1) as check_in_due", [id]));
  });
  app.post("/v1/safety/sessions/:id/alert", async (request, reply) => {
    const { id } = parse(Id, request.params);
    await guard.command(request, (q) => q.rows("select hp.alert_now($1)", [id]));
    // Queued is all that is known here. The session says how far each message got.
    return reply.status(202).send({ request_id: id, state: "accepted" });
  });
  app.post("/v1/safety/sessions/:id/end", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { all_right } = parse(z.strictObject({ all_right: z.boolean() }), request.body);
    await guard.command(request, (q) => q.rows("select hp.end_safety_session($1, $2)", [id, all_right]));
    return reply.status(204).send();
  });

  // Which phones to lock a position for, and the locked notes themselves.
  app.get("/v1/safety/sessions/:id/phones", (request) => {
    guard.requireFlag("adult_safety_sessions");
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => ({ items: await q.rows("select * from hp.contact_devices($1)", [id]) }));
  });
  app.put("/v1/safety/sessions/:id/notes", async (request, reply) => {
    guard.requireFlag("adult_safety_sessions");
    const { id } = parse(Id, request.params);
    const { notes } = parse(z.strictObject({ notes: z.record(z.uuid(), z.base64url().min(60).max(2000)) }), request.body);
    if (Object.keys(notes).length > 25) parse(z.never(), notes);
    await guard.command(request, (q) => q.rows("select hp.leave_session_notes($1, $2)", [id, notes]));
    return reply.status(204).send();
  });

  app.get("/v1/safety/shared", (request) =>
    guard.deviceRead(request, async (q) => ({ items: await q.rows("select * from hp.sessions_shared_with_me()") })));
  app.post("/v1/safety/shared/:id/acknowledge", async (request, reply) => {
    const { id } = parse(Id, request.params);
    await guard.command(request, (q) => q.rows("select hp.acknowledge_session($1)", [id]));
    return reply.status(204).send();
  });
}
