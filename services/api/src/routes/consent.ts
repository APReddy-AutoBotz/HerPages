import type { FastifyInstance } from "fastify";
import { ConsentPurpose, type FeatureFlagName } from "@herpages/contracts";
import { z } from "zod";
import { accepted, type Guard, Id, OPEN, parse, PER_ADDRESS } from "../http.js";

/** A consent can only be collected for something that is actually switched on. */
const FLAG_FOR: Readonly<Record<ConsentPurpose, FeatureFlagName>> = {
  service_account: "real_personal_vault",
  encrypted_backup: "cloud_vault_backup",
  child_history: "real_child_processing",
  minor_participation: "minor_participation",
  program_application: "partner_applications",
  adult_community: "adult_community",
  adult_ai_selected: "cloud_ai_adult_selected",
  adult_safety_session: "adult_safety_sessions",
};

const ConsentCommand = z.strictObject({
  subject_id: z.uuid(),
  purpose: ConsentPurpose,
  notice_version: z.string().min(1).max(40),
  assurance_reference: z.string().min(1).max(200),
  program_id: z.uuid().optional(),
});

const RECEIPT = `id as receipt_id, actor_id, subject_id, purpose, notice_version, policy_version,
  assurance_reference, granted_at, withdrawn_at, state`;

export function consentRoutes(app: FastifyInstance, guard: Guard) {
  app.get("/v1/notices", OPEN, async (request) => {
    await guard.limit("public", guard.visitor(request), PER_ADDRESS.publicReads);
    const items = await guard.services.db.asPublic((q) =>
      q.rows("select purpose, version, text_sha256 from hp.notices order by purpose"));
    return { items };
  });

  app.get("/v1/consents", (request) =>
    guard.read(request, async (q) => ({
      items: await q.rows(`select ${RECEIPT} from hp.consents order by granted_at desc, id limit 200`),
    })));

  app.post("/v1/consents", async (request, reply) => {
    const body = parse(ConsentCommand, request.body);
    guard.requireFlag(FLAG_FOR[body.purpose]);
    const receipt = await guard.command(request, (q) =>
      q.one(`select ${RECEIPT} from hp.record_consent($1, $2, $3, $4, $5)`,
        [body.subject_id, body.purpose, body.notice_version, body.assurance_reference, body.program_id ?? null]));
    return reply.status(201).send(receipt);
  });

  // Ending something is never behind a switch.
  app.post("/v1/consents/:id/withdraw", async (request, reply) => {
    const { id } = parse(Id, request.params);
    await guard.command(request, (q) => q.one("select id from hp.withdraw_consent($1)", [id]));
    return accepted(reply, id);
  });

  app.get("/v1/relationships", (request) =>
    guard.read(request, async (q) => ({
      // Says whether asking makes sense. The switch itself is checked again on every request.
      open: guard.services.flags.real_child_processing?.enabled === true,
      items: await q.rows(
        `select r.id, r.subject_id, r.role, r.state, r.starts_at, r.expires_at, r.actor_id = hp.principal_id() as you_are_the_guardian,
           hp.guardian_evidence(r.id) as assurance_reference
         from hp.relationships r order by r.created_at limit 100`),
    })));

  app.post("/v1/relationships", async (request, reply) => {
    guard.requireFlag("real_child_processing");
    const made = await guard.command(request, (q) => q.one("select hp.propose_guardianship() as id"));
    return reply.status(201).send(made);
  });

  app.post("/v1/relationships/:id/suspend", async (request, reply) => {
    const { id } = parse(Id, request.params);
    const { permanently } = parse(z.strictObject({ permanently: z.boolean().default(false) }), request.body ?? {});
    await guard.command(request, (q) => q.rows("select hp.suspend_relationship($1, $2)", [id, permanently]));
    return accepted(reply, id);
  });
}
