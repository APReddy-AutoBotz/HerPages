import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { type Guard, Id, parse } from "../http.js";

const STRONG = { strong: true } as const;
const Name = z.string().trim().min(2).max(40);
const Circle = z.strictObject({
  name: z.string().trim().min(2).max(80),
  about: z.string().trim().min(2).max(500),
  rules: z.string().trim().min(10).max(4000),
});
const Program = z.strictObject({
  title: z.string().trim().min(2).max(120),
  scope: z.string().trim().min(10).max(1000),
  boundaries: z.string().trim().min(10).max(4000),
  weeks: z.number().int().min(1).max(26),
});
const Reason = z.string().trim().min(3).max(1000);
const Category = z.enum(["harassment", "threat", "sexual", "minor_at_risk", "self_harm", "personal_information", "impersonation", "scam", "other"]);
const Checks = z.array(z.strictObject({ what: z.enum(["identity", "references", "training", "interview"]), on: z.iso.date() })).min(1).max(6);
const Answer = z.strictObject({ accept: z.boolean() });

/**
 * Circles, mentoring and moderation. Joining and writing need the switch. Leaving, taking
 * words back, blocking, reporting and appealing work whatever is switched on.
 */
export function communityRoutes(app: FastifyInstance, guard: Guard) {
  /** A command that changes one thing named in the path and answers with nothing. */
  const act = (path: string, sql: string, options: { flag?: "adult_community" | "mentor_programs"; strong?: boolean } = {}) =>
    app.post(path, async (request, reply) => {
      if (options.flag) guard.requireFlag(options.flag);
      const { id } = parse(Id, request.params);
      await guard.command(request, (q) => q.rows(sql, [id]), options.strong ? STRONG : undefined);
      return reply.status(204).send();
    });

  // ------------------------------------------------------------ circles
  app.get("/v1/circles", (request) => {
    guard.requireFlag("adult_community");
    return guard.read(request, async (q) => ({
      items: await q.rows(
        `select g.id, g.kind, g.name, g.about, g.rules, g.state, m.alias as your_name, hp.community_staffed() as open_for_writing
         from hp.groups g left join hp.group_members m on m.group_id = g.id and m.principal_id = hp.principal_id() and m.state = 'active'
         where g.kind = 'circle' or m.id is not null order by g.name, g.id limit 200`),
    }));
  });
  app.post("/v1/circles", async (request, reply) => {
    guard.requireFlag("adult_community");
    const body = parse(Circle, request.body);
    return reply.status(201).send(await guard.command(request, (q) => q.one("select hp.save_circle(null, $1) as id", [body]), STRONG));
  });
  app.put("/v1/circles/:id", (request) => {
    const { id } = parse(Id, request.params);
    const body = parse(Circle, request.body);
    return guard.command(request, (q) => q.one("select hp.save_circle($1, $2) as id", [id, body]), STRONG);
  });
  app.post("/v1/circles/:id/state", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { state } = parse(z.strictObject({ state: z.enum(["open", "paused", "closed"]) }), request.body);
    if (state === "open") guard.requireFlag("adult_community");
    await guard.command(request, (q) => q.rows("select hp.set_circle_state($1, $2)", [id, state]), STRONG);
    return reply.status(204).send();
  });
  app.post("/v1/circles/:id/join", async (request, reply) => {
    guard.requireFlag("adult_community");
    const { id } = parse(Id, request.params);
    const { name } = parse(z.strictObject({ name: Name }), request.body);
    return reply.status(201).send(await guard.command(request, (q) => q.one("select hp.join_circle($1, $2) as id", [id, name])));
  });
  act("/v1/circles/:id/leave", "select hp.leave_circle($1)");

  app.get("/v1/circles/:id/posts", (request) => {
    guard.requireFlag("adult_community");
    const { id } = parse(Id, request.params);
    const { before } = parse(z.object({ before: z.iso.datetime({ offset: true }).optional() }), request.query);
    return guard.read(request, async (q) => ({ items: await q.rows("select * from hp.read_posts($1, $2)", [id, before ?? null]) }));
  });
  app.post("/v1/circles/:id/posts", async (request, reply) => {
    guard.requireFlag("adult_community");
    const { id } = parse(Id, request.params);
    const { text, reply_to } = parse(z.strictObject({ text: z.string().trim().min(1).max(2000), reply_to: z.uuid().optional() }), request.body);
    return reply.status(201).send(await guard.command(request, (q) => q.one("select id, state from hp.write_post($1, $2, $3)", [id, text, reply_to ?? null])));
  });
  act("/v1/posts/:id/withdraw", "select hp.withdraw_post($1)");
  app.post("/v1/posts/:id/report", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { category } = parse(z.strictObject({ category: Category }), request.body);
    await guard.command(request, (q) => q.rows("select hp.report_post($1, $2)", [id, category]));
    return reply.status(204).send();
  });
  act("/v1/members/:id/block", "select hp.block_member($1)");
  act("/v1/members/:id/unblock", "select hp.unblock_member($1)");
  app.get("/v1/blocks", (request) => guard.read(request, async (q) => ({ items: await q.rows("select * from hp.my_blocks()") })));
  app.get("/v1/reports", (request) => guard.read(request, async (q) => ({ items: await q.rows("select * from hp.my_reports()") })));

  // --------------------------------------------------------- moderation
  app.get("/v1/moderation/cases", (request) =>
    guard.read(request, async (q) => ({
      staffed: (await q.one<{ yes: boolean }>("select hp.community_staffed() as yes")).yes,
      items: await q.rows("select * from hp.moderation_queue()"),
    }), STRONG));
  app.get("/v1/moderation/cases/:id", (request) => {
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => (await q.one<{ file: object }>("select hp.read_case($1) as file", [id])).file, STRONG);
  });
  act("/v1/moderation/cases/:id/take", "select hp.take_case($1)", STRONG);
  act("/v1/moderation/cases/:id/release", "select hp.release_case($1)", STRONG);
  act("/v1/moderation/cases/:id/escalate", "select hp.escalate_case($1)", STRONG);
  app.post("/v1/moderation/cases/:id/decide", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const body = parse(z.strictObject({
      action: z.enum(["no_action", "remove_post", "remove_from_circle", "suspend"]),
      reason: Reason,
      days: z.number().int().min(1).max(365).optional(),
    }), request.body);
    await guard.command(request, (q) => q.rows("select hp.decide_case($1, $2, $3, $4)", [id, body.action, body.reason, body.days ?? null]), STRONG);
    return reply.status(204).send();
  });
  app.post("/v1/moderation/cases/:id/decide-appeal", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { overturn, reason } = parse(z.strictObject({ overturn: z.boolean(), reason: Reason }), request.body);
    await guard.command(request, (q) => q.rows("select hp.decide_appeal($1, $2, $3)", [id, overturn, reason]), STRONG);
    return reply.status(204).send();
  });
  app.get("/v1/moderation/decisions", (request) =>
    guard.read(request, async (q) => ({ items: await q.rows("select * from hp.decisions_about_me()") })));
  app.post("/v1/moderation/decisions/:id/appeal", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { text } = parse(z.strictObject({ text: z.string().trim().min(3).max(2000) }), request.body);
    await guard.command(request, (q) => q.rows("select hp.appeal_case($1, $2)", [id, text]));
    return reply.status(204).send();
  });

  // ---------------------------------------------------------- mentoring
  const PROGRAM = "id, org_id, title, scope, boundaries, weeks, state";
  app.get("/v1/mentor-programs", (request) => {
    guard.requireFlag("mentor_programs");
    return guard.read(request, async (q) => ({ items: await q.rows(`select ${PROGRAM} from hp.mentor_programs order by title, id limit 200`) }));
  });
  app.post("/v1/organizations/:id/mentor-programs", async (request, reply) => {
    guard.requireFlag("mentor_programs");
    const { id } = parse(Id, request.params);
    const body = parse(Program, request.body);
    return reply.status(201).send(await guard.command(request, (q) => q.one("select hp.save_mentor_program($1, null, $2) as id", [id, body]), STRONG));
  });
  app.post("/v1/mentor-programs/:id/state", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { state } = parse(z.strictObject({ state: z.enum(["open", "closed"]) }), request.body);
    if (state === "open") guard.requireFlag("mentor_programs");
    await guard.command(request, (q) => q.rows("select hp.set_mentor_program_state($1, $2)", [id, state]), STRONG);
    return reply.status(204).send();
  });
  app.get("/v1/mentor-programs/:id/mentors", (request) => {
    guard.requireFlag("mentor_programs");
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => ({ items: await q.rows("select * from hp.mentors_in($1)", [id]) }));
  });
  app.post("/v1/mentor-programs/:id/mentors", async (request, reply) => {
    guard.requireFlag("mentor_programs");
    const { id } = parse(Id, request.params);
    const body = parse(z.strictObject({ name: Name, offers: z.string().trim().min(2).max(500), places: z.number().int().min(1).max(10) }), request.body);
    return reply.status(201).send(await guard.command(request, (q) =>
      q.one("select hp.offer_mentoring($1, $2, $3, $4) as id", [id, body.name, body.offers, body.places])));
  });
  // Your own offers, and for an owner the offers made to their organization's programs.
  app.get("/v1/mentors", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows(`select id, program_id, alias, offers, places, checks, state, principal_id = hp.principal_id() as yours
        from hp.mentors order by created_at limit 200`),
    })));
  app.post("/v1/mentors/:id/accept", async (request, reply) => {
    guard.requireFlag("mentor_programs");
    const { id } = parse(Id, request.params);
    const { checks } = parse(z.strictObject({ checks: Checks }), request.body);
    await guard.command(request, (q) => q.rows("select hp.accept_mentor($1, $2)", [id, JSON.stringify(checks)]), STRONG);
    return reply.status(204).send();
  });
  act("/v1/mentors/:id/end", "select hp.end_mentor($1)");
  app.post("/v1/mentors/:id/requests", async (request, reply) => {
    guard.requireFlag("mentor_programs");
    const { id } = parse(Id, request.params);
    const { name } = parse(z.strictObject({ name: Name }), request.body);
    return reply.status(201).send(await guard.command(request, (q) => q.one("select hp.request_mentorship($1, $2) as id", [id, name])));
  });
  app.get("/v1/mentorships", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows(`select id, mentor_id, alias, state, group_id as circle_id, ends_at, mentee_id = hp.principal_id() as you_asked
        from hp.mentorships order by created_at desc limit 200`),
    })));
  app.post("/v1/mentorships/:id/answer", (request) => {
    guard.requireFlag("mentor_programs");
    const { id } = parse(Id, request.params);
    const { accept } = parse(Answer, request.body);
    return guard.command(request, (q) => q.one("select hp.answer_mentorship($1, $2) as circle_id", [id, accept]));
  });
  act("/v1/mentorships/:id/end", "select hp.end_mentorship($1)");
}
