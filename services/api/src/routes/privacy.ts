import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { type Guard, Id, parse } from "../http.js";

interface ExportedApplication {
  id: string;
  answers: Record<string, string>;
}

/** Leaving, taking your data and cutting off a phone always work, whatever is switched off. */
export function privacyRoutes(app: FastifyInstance, guard: Guard) {
  const { fields } = guard.services;

  app.post("/v1/privacy/deletions", async (request, reply) => {
    const body = parse(z.strictObject({
      scope: z.enum(["account", "vault_backup", "application", "community_content"]),
      resource_id: z.uuid(),
    }), request.body);
    const job = await guard.command(request, (q) =>
      q.one("select request_id, status as state from hp.request_deletion($1, $2)", [body.scope, body.resource_id]),
      { fresh: body.scope === "account" });
    return reply.status(202).send(job);
  });

  app.get("/v1/privacy/deletions", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows("select request_id, class as scope, status as state, requested_at, completed_at from hp.deletion_jobs order by requested_at desc limit 100"),
    })));

  app.get("/v1/privacy/export", (request) =>
    guard.read(request, async (q) => {
      const { body, mine } = await q.one<{ body: { applications: ExportedApplication[] }; mine: string }>(
        "select hp.export_account() as body, hp.own_subject() as mine");
      const programs = new Map((await q.rows<{ id: string; program_id: string }>(
        "select id, program_id from hp.applications where applicant_ref = $1", [mine])).map((a) => [a.id, a.program_id]));
      const { connected, plan, safety } = await q.one<{ connected: object; plan: object; safety: object | null }>(
        "select hp.export_connected() as connected, hp.my_plan() as plan, hp.my_safety_session() as safety");
      return {
        ...body, ...connected, plan, safety_session: safety,
        applications: body.applications.map((a) => ({
          ...a,
          answers: Object.fromEntries(Object.entries(a.answers).map(([name, value]) =>
            [name, fields.open(Buffer.from(value, "base64"), ["application", programs.get(a.id) ?? "", mine, name])])),
        })),
        not_included: "Your private Pages are not here. The service never receives them; export them from the app.",
      };
    }, { fresh: true }));

  app.get("/v1/devices", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows("select device_id, enrollment_state as state, enrolled_at, revoked_at from hp.devices order by created_at"),
    })));

  app.post("/v1/devices/:id/revoke", async (request, reply) => {
    const { id } = parse(Id, request.params);
    await guard.command(request, (q) => q.one("select hp.revoke_device($1)", [id]), { fresh: true });
    return reply.status(202).send({ request_id: id, state: "accepted" });
  });

  app.put("/v1/devices/:id/push-token", async (request, reply) => {
    guard.requireFlag("real_personal_vault");
    const { id } = parse(Id, request.params);
    const { token } = parse(z.strictObject({ token: z.string().min(16).max(2048) }), request.body);
    const sealed = fields.seal(token, ["push-token"]);
    await guard.command(request, (q) => q.one("select hp.register_push_token($1, $2)", [id, sealed]));
    return reply.status(204).send();
  });
}
