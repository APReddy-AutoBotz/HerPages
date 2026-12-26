import { createHash } from "node:crypto";
import {
  type AssistantProvider, AssistanceRequest, check, cost, LIMITATIONS, type ListingSource, mostItCanCost, prepare,
  type PreparedRequest, screenTyped, TEMPLATE_VERSION,
} from "@herpages/assistance";
import { publishedActivity } from "@herpages/catalog";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { ApiError } from "../errors.js";
import { type Guard, parse } from "../http.js";
import { publishedActivities } from "./activities.js";

const WAIT_MS = 20_000;
const LISTING = `id, title, organizer, source_url, category, countries, mode,
  json_build_object('min_age', min_age, 'max_age', max_age, 'description', eligibility_description) as eligibility,
  cost_status, deadline, timezone`;

/**
 * One question, one answer. Nothing the person typed and nothing the model wrote is stored or
 * logged: only that a request was made, what for, and what it cost.
 */
export function assistanceRoutes(app: FastifyInstance, guard: Guard) {
  const provider = (): AssistantProvider => {
    guard.requireFlag("cloud_ai_adult_selected");
    const { assistant } = guard.services;
    if (!assistant) throw new ApiError("DEPENDENCY_UNAVAILABLE");
    return assistant;
  };

  /** What would be sent, or why nothing will be. The listing always comes from the published record. */
  async function ready(request: AssistanceRequest): Promise<PreparedRequest | "help_first" | "about_someone_else" | "private_details"> {
    if (request.purpose === "plan_goal") {
      const found = screenTyped(request.goal);
      if (found !== "ok") return found;
      const reviewed = (await publishedActivities(guard)).flatMap((record) => publishedActivity(record) ?? []);
      return prepare(request, null, reviewed.length > 0 ? reviewed : undefined);
    }
    const listing = await guard.services.db.asPublic((q) =>
      q.one<Omit<ListingSource, "deadline"> & { deadline: Date | string | null }>(`select ${LISTING} from hp.opportunities where id = $1`, [request.opportunity_id]));
    return prepare(request, { ...listing, deadline: listing.deadline ? new Date(listing.deadline).toISOString() : null });
  }

  /** Ties her approval to this exact text and this supplier. Any change asks her again. */
  const seal = (p: AssistantProvider, r: PreparedRequest) =>
    createHash("sha256").update(JSON.stringify([TEMPLATE_VERSION, p.name, p.model, p.keeps, r.purpose, r.system, r.disclosed])).digest("hex");

  app.post("/v1/ai/previews", async (request) => {
    await guard.principal(request);
    const p = provider();
    const prepared = await ready(parse(AssistanceRequest, request.body));
    if (typeof prepared === "string") return { state: prepared };
    return { state: "ready", text: prepared.disclosed, provider: p.name, model: p.model, provider_keeps: p.keeps, approval: seal(p, prepared) };
  });

  app.post("/v1/ai/requests", async (request) => {
    const me = await guard.principal(request);
    const p = provider();
    const body = parse(z.strictObject({ ask: AssistanceRequest, approval: z.string().regex(/^[a-f0-9]{64}$/) }), request.body);
    const prepared = await ready(body.ask);
    if (typeof prepared === "string") return { state: prepared };
    if (body.approval !== seal(p, prepared)) throw new ApiError("CONFLICT");

    const { db } = guard.services;
    const most = mostItCanCost(p, prepared);
    // Age, agreement, allowance and budget are all decided here, before anything leaves.
    const { id } = await guard.command(request, (q) =>
      q.one<{ id: string }>("select hp.reserve_assistance(hp.own_subject(), $1, $2, $3, $4) as id", [prepared.purpose, TEMPLATE_VERSION, p.model, most]));
    // A repeat of the same request stops here. It is never sent twice.
    await db.asUser(me, (q) => q.rows("select hp.send_assistance($1)", [id]));

    const finish = (result: "answered" | "refused" | "failed", code: string, micros: number, input: number, output: number) =>
      db.asUser(me, async (q) => {
        await q.rows("select hp.finish_assistance($1, $2, $3, $4, $5, $6)", [id, result, code, micros, input, output]);
        return (await q.one<{ yes: boolean }>("select hp.has_consent(hp.own_subject(), 'adult_ai_selected') as yes")).yes;
      });

    let reply: Awaited<ReturnType<AssistantProvider["complete"]>>;
    try {
      reply = await p.complete({
        system: prepared.system, disclosed: prepared.disclosed, maxOutputTokens: prepared.maxOutputTokens, signal: AbortSignal.timeout(WAIT_MS),
      });
    } catch {
      // It may have been charged, so it counts in full.
      await finish("failed", "no_answer", most, 0, 0);
      throw new ApiError("DEPENDENCY_UNAVAILABLE");
    }
    const checked = check(reply.text, prepared);
    const micros = cost(p, reply.inputTokens, reply.outputTokens);
    const stillAgrees = await finish(checked.ok ? "answered" : "refused", checked.ok ? "shown" : checked.code, micros, reply.inputTokens, reply.outputTokens);
    if (!stillAgrees) throw new ApiError("CONSENT_REQUIRED");
    if (!checked.ok) return { state: "not_shown" };
    return {
      state: "answered", draft: checked.draft, written_by: `${p.name}, ${p.model}`,
      sources: prepared.listing ? [{ id: prepared.listing.id, title: prepared.listing.title, url: prepared.listing.source_url }] : [],
      limitations: LIMITATIONS,
    };
  });
}
