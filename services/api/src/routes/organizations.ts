import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { type Guard, Id, parse } from "../http.js";

const FieldName = z.enum(["display_name", "contact_email", "school_or_employer", "field_of_study",
  "statement", "support_needed", "guardian_contact_email"]);
const STRONG = { strong: true } as const;
const Program = z.strictObject({
  title: z.string().trim().min(1).max(180),
  min_age: z.number().int().min(0).max(120).nullable(),
  max_age: z.number().int().min(0).max(120).nullable(),
  allowed_fields: z.array(FieldName).min(1).max(12),
  retention_days: z.number().int().min(7).max(365).default(90),
});
const Member = z.object({ id: z.uuid(), member: z.uuid() });
const PROGRAM = "id, org_id, title, min_age, max_age, allowed_fields, retention_days, state";

/** Ties a sealed answer to one person's application to one program. */
const context = (program: string, applicant: string, field: string) => ["application", program, applicant, field];

export function organizationRoutes(app: FastifyInstance, guard: Guard) {
  const { fields } = guard.services;

  app.get("/v1/organizations", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows(
        `select o.id, o.name, o.verification_state, m.role as your_role from hp.organizations o
         left join hp.org_memberships m on m.org_id = o.id and m.principal_id = hp.principal_id() and m.status = 'active'
         order by o.created_at limit 200`),
    })));

  app.post("/v1/organizations", async (request, reply) => {
    guard.requireFlag("published_catalog");
    const { name } = parse(z.strictObject({ name: z.string().trim().min(2).max(120) }), request.body);
    const made = await guard.command(request, (q) => q.one("select hp.register_organization($1) as id", [name]), STRONG);
    return reply.status(201).send(made);
  });

  app.post("/v1/organizations/:id/decide", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { decision } = parse(z.strictObject({ decision: z.enum(["verified", "suspended"]) }), request.body);
    if (decision === "verified") guard.requireFlag("published_catalog");
    await guard.command(request, (q) => q.rows("select hp.decide_organization($1, $2)", [id, decision]), STRONG);
    return reply.status(204).send();
  });

  app.get("/v1/organizations/:id/members", (request) => {
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => ({
      items: await q.rows("select principal_id, role, status, granted_at from hp.org_memberships where org_id = $1 order by granted_at", [id]),
    }), STRONG);
  });

  app.put("/v1/organizations/:id/members/:member", async (request, reply) => {
    guard.requireFlag("published_catalog");
    const { id, member } = parse(Member, request.params);
    const { role } = parse(z.strictObject({ role: z.enum(["owner", "author", "reviewer"]) }), request.body);
    await guard.command(request, (q) => q.rows("select hp.set_org_member($1, $2, $3)", [id, member, role]), { ...STRONG, fresh: true });
    return reply.status(204).send();
  });

  app.post("/v1/organizations/:id/members/:member/revoke", async (request, reply) => {
    const { id, member } = parse(Member, request.params);
    await guard.command(request, (q) => q.rows("select hp.revoke_org_member($1, $2)", [id, member]), STRONG);
    return reply.status(204).send();
  });

  // ---------------------------------------------------------- programs
  app.get("/v1/programs", (request) => {
    guard.requireFlag("partner_applications");
    return guard.read(request, async (q) => ({
      items: await q.rows(`select ${PROGRAM}, (hp.program_label(id)).organizer from hp.programs order by title, id limit 200`),
    }));
  });

  app.post("/v1/organizations/:id/programs", async (request, reply) => {
    guard.requireFlag("partner_applications");
    const { id } = parse(Id, request.params);
    const body = parse(Program, request.body);
    const made = await guard.command(request, (q) =>
      q.one(`select ${PROGRAM} from hp.save_program($1, null, $2)`, [id, body]), STRONG);
    return reply.status(201).send(made);
  });

  app.put("/v1/programs/:id", (request) => {
    guard.requireFlag("partner_applications");
    const { id } = parse(Id, request.params);
    const body = parse(Program, request.body);
    return guard.command(request, async (q) => {
      const { org_id } = await q.one<{ org_id: string }>("select org_id from hp.programs where id = $1", [id]);
      return q.one(`select ${PROGRAM} from hp.save_program($1, $2, $3)`, [org_id, id, body]);
    }, STRONG);
  });

  app.post("/v1/programs/:id/state", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { state } = parse(z.strictObject({ state: z.enum(["open", "closed"]) }), request.body);
    if (state === "open") guard.requireFlag("partner_applications");
    await guard.command(request, (q) => q.rows("select hp.set_program_state($1, $2)", [id, state]), STRONG);
    return reply.status(204).send();
  });

  app.get("/v1/programs/:id/report", (request) => {
    guard.requireFlag("partner_applications");
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => (await q.one<{ report: object }>("select hp.program_report($1) as report", [id])).report, STRONG);
  });

  // ------------------------------------------------------ applications
  app.post("/v1/programs/:id/applications", async (request, reply) => {
    guard.requireFlag("partner_applications");
    const { id } = parse(Id, request.params);
    const body = parse(z.strictObject({
      applicant_id: z.uuid(),
      answers: z.partialRecord(FieldName, z.string().trim().min(1).max(4000))
        .refine((answers) => Object.keys(answers).length > 0),
    }), request.body);
    const sealed = Object.fromEntries(Object.entries(body.answers).map(([name, value]) =>
      [name, fields.seal(value, context(id, body.applicant_id, name)).toString("base64")]));
    const made = await guard.command(request, (q) =>
      q.one("select hp.submit_application($1, $2, $3) as id", [id, body.applicant_id, sealed]));
    return reply.status(201).send(made);
  });

  app.get("/v1/programs/:id/applications", (request) => {
    guard.requireFlag("partner_applications");
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => ({
      items: await q.rows(
        `select a.id, a.state, a.submitted_at, a.retention_until from hp.applications a join hp.programs p on p.id = a.program_id
         where a.program_id = $1 and hp.has_org_role(p.org_id, array['owner', 'reviewer'])
         order by a.submitted_at, a.id limit 200`, [id]),
    }), STRONG);
  });

  app.get("/v1/applications", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows(
        `select a.id, a.program_id, l.title as program_title, l.organizer, a.applicant_ref as applicant_id, a.state, a.submitted_at, a.retention_until
         from hp.applications a, hp.program_label(a.program_id) l
         where a.applicant_ref = (select hp.own_subject()) or a.applicant_ref = any ((select hp.children_i_guard())::uuid[])
         order by a.submitted_at desc, a.id limit 200`),
    })));

  app.get("/v1/applications/:id/answers", (request) => {
    guard.requireFlag("partner_applications");
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => {
      const place = await q.one<{ program_id: string; applicant_ref: string }>(
        "select program_id, applicant_ref from hp.applications where id = $1", [id]);
      const rows = await q.rows<{ field_name: string; encrypted_value: Buffer }>("select * from hp.open_application($1)", [id]);
      return { answers: Object.fromEntries(rows.map((r) =>
        [r.field_name, fields.open(r.encrypted_value, context(place.program_id, place.applicant_ref, r.field_name))])) };
    }, STRONG);
  });

  app.post("/v1/applications/:id/withdraw", async (request, reply) => {
    const { id } = parse(Id, request.params);
    await guard.command(request, (q) => q.rows("select hp.withdraw_application($1)", [id]));
    return reply.status(204).send();
  });

  app.post("/v1/applications/:id/decide", async (request, reply) => {
    guard.requireFlag("partner_applications");
    const { id } = parse(Id, request.params);
    const { decision } = parse(z.strictObject({ decision: z.enum(["in_review", "accepted", "declined"]) }), request.body);
    await guard.command(request, (q) => q.rows("select hp.decide_application($1, $2)", [id, decision]), STRONG);
    return reply.status(204).send();
  });
}
