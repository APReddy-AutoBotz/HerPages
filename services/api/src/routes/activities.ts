import { ActivityContent } from "@herpages/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { type Guard, Id, OPEN, parse, PER_ADDRESS } from "../http.js";

const STRONG = { strong: true } as const;
const Draft = ActivityContent.strict();
const AtRevision = z.strictObject({ expected_revision: z.number().int().min(1) });

const PUBLIC = "id, title, purpose, themes, min_age, max_age, minutes, materials, steps, adaptations, safety, source, verified_at, next_review_at";
const DESK = `${PUBLIC}, status, revision, updated_at`;

/** What anybody may read. Dates as text, as they go over the wire. */
export async function publishedActivities(guard: Guard): Promise<object[]> {
  if (!guard.services.flags.published_catalog?.enabled) return [];
  // Fits in one answer for a long time: an activity is a few hundred words at most.
  const rows = await guard.services.db.asPublic((q) => q.rows(`select ${PUBLIC} from hp.activities order by title, id limit 500`));
  return JSON.parse(JSON.stringify(rows)) as object[];
}

/** Activities, written and approved at HerPages' own desk (FR-026). No organization can write one. */
export function activityRoutes(app: FastifyInstance, guard: Guard) {
  app.get("/v1/catalog/activities", OPEN, async (request, reply) => {
    guard.requireFlag("published_catalog");
    await guard.limit("public", guard.visitor(request), PER_ADDRESS.publicReads);
    return reply.header("cache-control", "public, max-age=60").send({ items: await publishedActivities(guard) });
  });

  app.get("/v1/editorial/activities", (request) =>
    guard.read(request, async (q) => {
      await q.one("select 1 where hp.is_staff('editor')");
      return { items: await q.rows(`select ${DESK} from hp.activities where status <> 'archived' order by status = 'under_review' desc, updated_at desc, id limit 500`) };
    }, STRONG));

  app.post("/v1/editorial/activities", async (request, reply) => {
    guard.requireFlag("published_catalog");
    const draft = parse(Draft, request.body);
    return reply.status(201).send(await guard.command(request, (q) => q.one(`select ${DESK} from hp.save_activity(null, null, $1)`, [draft]), STRONG));
  });

  app.get("/v1/editorial/activities/:id", (request) => {
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => ({
      activity: await q.one(`select ${DESK} from hp.activities where id = $1`, [id]),
      yours: (await q.rows("select 1 from hp.activity_revisions where activity_id = $1 and author_id = hp.principal_id()", [id])).length > 0,
      revisions: await q.rows("select revision, content, created_at from hp.activity_revisions where activity_id = $1 order by revision", [id]),
      decisions: await q.rows("select revision, decision, reason, decided_at from hp.activity_reviews where activity_id = $1 order by decided_at", [id]),
    }), STRONG);
  });

  app.put("/v1/editorial/activities/:id", (request) => {
    guard.requireFlag("published_catalog");
    const { id } = parse(Id, request.params);
    const body = parse(AtRevision.extend({ activity: Draft }), request.body);
    return guard.command(request, (q) => q.one(`select ${DESK} from hp.save_activity($1, $2, $3)`, [id, body.expected_revision, body.activity]), STRONG);
  });

  app.post("/v1/editorial/activities/:id/submit", (request) => {
    guard.requireFlag("published_catalog");
    const { id } = parse(Id, request.params);
    const { expected_revision } = parse(AtRevision, request.body);
    return guard.command(request, (q) => q.one(`select ${DESK} from hp.submit_activity($1, $2)`, [id, expected_revision]), STRONG);
  });

  app.post("/v1/editorial/activities/:id/decide", (request) => {
    const { id } = parse(Id, request.params);
    const body = parse(AtRevision.extend({
      decision: z.enum(["published", "rechecked", "changes_requested", "suspended", "archived"]), reason: z.string().trim().min(3).max(1000),
    }), request.body);
    // Taking something down works even while the catalog is switched off.
    if (body.decision === "published" || body.decision === "rechecked") guard.requireFlag("published_catalog");
    return guard.command(request, (q) =>
      q.one(`select ${DESK} from hp.decide_activity($1, $2, $3, $4)`, [id, body.expected_revision, body.decision, body.reason]), STRONG);
  });
}
