import type { FastifyInstance } from "fastify";
import { Eligibility, Opportunity } from "@herpages/contracts";
import { z } from "zod";
import { ApiError } from "../errors.js";
import { type Guard, Id, OPEN, parse, PER_ADDRESS } from "../http.js";

const STRONG = { strong: true } as const;
const Draft = Opportunity.omit({ id: true, status: true, verified_at: true })
  .extend({ eligibility: Eligibility.strict() })
  .strict();
const Change = z.strictObject({ expected_revision: z.number().int().min(1), listing: Draft });
const AtRevision = z.strictObject({ expected_revision: z.number().int().min(1) });
const Decision = AtRevision.extend({ reason: z.string().trim().min(3).max(1000) });

const PUBLIC = `id, title, organizer, source_url, application_url, category, countries, mode,
  json_build_object('min_age', min_age, 'max_age', max_age, 'description', eligibility_description) as eligibility,
  cost_status, deadline, timezone, status, verified_at, is_demo`;
const REASONS = ["wrong_information", "expired", "suspicious_fee", "unsafe_request", "other"] as const;
const WORKSPACE = `${PUBLIC}, revision, org_id, next_review_at, updated_at`;

const Page = z.object({
  cursor: z.string().max(256).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
const Cursor = z.tuple([z.string().regex(/^(infinity|[0-9: .+-]{10,40})$/), z.uuid()]);

function readCursor(text: string | undefined): [string, string] {
  if (text === undefined) return ["-infinity", "00000000-0000-0000-0000-000000000000"];
  try {
    return Cursor.parse(JSON.parse(Buffer.from(text, "base64url").toString("utf8")));
  } catch {
    throw new ApiError("VALIDATION_ERROR", { fields: ["cursor"] });
  }
}

export function catalogRoutes(app: FastifyInstance, guard: Guard) {
  const { db } = guard.services;

  app.get("/v1/catalog/opportunities", OPEN, async (request, reply) => {
    guard.requireFlag("published_catalog");
    await guard.limit("public", guard.visitor(request), PER_ADDRESS.publicReads);
    const { cursor, limit } = parse(Page, request.query);
    const [after, afterId] = readCursor(cursor);
    const rows = await db.asPublic((q) =>
      q.rows<{ id: string; sort_key: string }>(
        `select ${PUBLIC}, coalesce(deadline, 'infinity')::text as sort_key from hp.opportunities
         where (coalesce(deadline, 'infinity'), id) > ($1::timestamptz, $2::uuid)
         order by coalesce(deadline, 'infinity'), id limit $3`,
        [after, afterId, limit + 1]));
    const last = rows.length > limit ? rows[limit - 1] : undefined;
    return reply.header("cache-control", "public, max-age=60").send({
      items: rows.slice(0, limit).map(({ sort_key: _, ...item }) => item),
      next_cursor: last ? Buffer.from(JSON.stringify([last.sort_key, last.id])).toString("base64url") : null,
    });
  });

  app.get("/v1/catalog/opportunities/:id", OPEN, async (request, reply) => {
    guard.requireFlag("published_catalog");
    await guard.limit("public", guard.visitor(request), PER_ADDRESS.publicReads);
    const { id } = parse(Id, request.params);
    const item = await db.asPublic((q) => q.one(`select ${PUBLIC} from hp.opportunities where id = $1`, [id]));
    return reply.header("cache-control", "public, max-age=60").send(item);
  });

  app.get("/v1/organizations/:id/opportunities", (request) => {
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => {
      await q.one("select id from hp.organizations where id = $1", [id]);
      return { items: await q.rows(`select ${WORKSPACE} from hp.opportunities where org_id = $1 order by updated_at desc, id limit 200`, [id]) };
    }, STRONG);
  });

  app.post("/v1/organizations/:id/opportunities", async (request, reply) => {
    guard.requireFlag("published_catalog");
    const { id } = parse(Id, request.params);
    const draft = parse(Draft, request.body);
    const made = await guard.command(request, (q) =>
      q.one(`select ${PUBLIC} from hp.save_opportunity($1, null, null, $2)`, [id, draft]), STRONG);
    return reply.status(201).send(made);
  });

  app.post("/v1/editorial/opportunities", async (request, reply) => {
    guard.requireFlag("published_catalog");
    const draft = parse(Draft, request.body);
    const made = await guard.command(request, (q) =>
      q.one(`select ${PUBLIC} from hp.save_opportunity(null, null, null, $1)`, [draft]), STRONG);
    return reply.status(201).send(made);
  });

  app.get("/v1/opportunities/:id", (request) => {
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => {
      const { reports, ...item } = await q.one<{ reports: object | null }>(
        `select ${WORKSPACE}, case when hp.is_staff('editor') then hp.open_reports(id) end as reports from hp.opportunities where id = $1`, [id]);
      return reports ? { ...item, reports } : item;
    }, STRONG);
  });

  app.put("/v1/opportunities/:id", (request) => {
    guard.requireFlag("published_catalog");
    const { id } = parse(Id, request.params);
    const body = parse(Change, request.body);
    return guard.command(request, async (q) => {
      const { org_id } = await q.one<{ org_id: string | null }>("select org_id from hp.opportunities where id = $1", [id]);
      return q.one(`select ${WORKSPACE} from hp.save_opportunity($1, $2, $3, $4)`, [org_id, id, body.expected_revision, body.listing]);
    }, STRONG);
  });

  app.post("/v1/opportunities/:id/submit", (request) => {
    guard.requireFlag("published_catalog");
    const { id } = parse(Id, request.params);
    const { expected_revision } = parse(AtRevision, request.body);
    return guard.command(request, (q) =>
      q.one(`select ${WORKSPACE} from hp.submit_opportunity($1, $2)`, [id, expected_revision]), STRONG);
  });

  app.get("/v1/editorial/queue", (request) =>
    guard.read(request, async (q) => {
      await q.one("select 1 where hp.is_staff('editor')");
      return { items: await q.rows(
        `select * from (select ${WORKSPACE}, coalesce(r.reports, '{}') as reports from hp.opportunities
             left join hp.all_open_reports() r on r.listing = id
           where status in ('under_review', 'published', 'suspended')) listing
         order by reports ?| array['suspicious_fee', 'unsafe_request'] desc, status = 'under_review' desc,
           reports <> '{}' desc, updated_at, id limit 200`) };
    }, STRONG));

  app.get("/v1/opportunities/:id/history", (request) => {
    const { id } = parse(Id, request.params);
    return guard.read(request, async (q) => {
      await q.one("select id from hp.opportunities where id = $1", [id]);
      return {
        revisions: await q.rows("select revision, content, created_at from hp.opportunity_revisions where opportunity_id = $1 order by revision", [id]),
        decisions: await q.rows("select revision, decision, reason, decided_at from hp.opportunity_reviews where opportunity_id = $1 order by decided_at", [id]),
      };
    }, STRONG);
  });

  app.post("/v1/opportunities/:id/publish", (request) => {
    guard.requireFlag("published_catalog");
    const { id } = parse(Id, request.params);
    const body = parse(Decision, request.body);
    return guard.command(request, (q) =>
      q.one(`select ${PUBLIC} from hp.decide_opportunity($1, $2, 'published', $3)`, [id, body.expected_revision, body.reason]), STRONG);
  });

  // Taking something down works even while the catalog is switched off.
  app.post("/v1/opportunities/:id/decide", (request) => {
    const { id } = parse(Id, request.params);
    const body = parse(Decision.extend({ decision: z.enum(["changes_requested", "suspended", "archived"]) }), request.body);
    return guard.command(request, (q) =>
      q.one(`select ${WORKSPACE} from hp.decide_opportunity($1, $2, $3, $4)`, [id, body.expected_revision, body.decision, body.reason]), STRONG);
  });

  app.post("/v1/opportunities/:id/recheck", (request) => {
    guard.requireFlag("published_catalog");
    const { id } = parse(Id, request.params);
    const body = parse(Decision, request.body);
    return guard.command(request, (q) =>
      q.one(`select ${WORKSPACE} from hp.recheck_opportunity($1, $2, $3)`, [id, body.expected_revision, body.reason]), STRONG);
  });

  // Anyone may say that something is wrong. Neither the person nor their address is kept.
  app.post("/v1/catalog/opportunities/:id/reports", OPEN, async (request, reply) => {
    guard.requireFlag("published_catalog");
    await guard.limit("report", guard.visitor(request), 5, 3600);
    const { id } = parse(Id, request.params);
    const { reason } = parse(z.strictObject({ reason: z.enum(REASONS) }), request.body);
    await db.asPublic((q) => q.rows("select hp.report_listing($1, $2)", [id, reason]));
    return reply.status(204).send();
  });
}
