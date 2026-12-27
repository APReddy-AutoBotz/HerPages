import type { FastifyInstance } from "fastify";
import { CapabilityName } from "@herpages/contracts";
import { evaluateCapability, subjectFromAttestation, type AssuranceLevel } from "@herpages/policy";
import { type Guard, PER_ADDRESS } from "../http.js";

const POLICY_VERSION = "draft-1";
const ADULT_AGE = { IN: 18 } as const;

export function accountRoutes(app: FastifyInstance, guard: Guard) {
  // Repeating this is harmless: the same sign-in always opens the same account.
  app.post("/v1/me", async (request, reply) => {
    guard.requireFlag("real_personal_vault");
    await guard.limit("open", guard.visitor(request), PER_ADDRESS.openings);
    const signIn = await guard.verified(request);
    await guard.services.db.asPublic((q) => q.one("select hp.open_account($1)", [signIn.authUserId]));
    return reply.status(204).send();
  });

  app.get("/v1/me", (request) =>
    guard.read(request, async (q) => {
      const account = await q.one<object>(
        `select p.id, s.id as subject_id, p.jurisdiction, s.assurance_status, hp.own_assurance() as assurance_reference
         from hp.principals p join hp.policy_subjects s on s.principal_id = p.id`);
      const roles = await q.rows<{ role: string; expires_at: Date }>(
        "select role, expires_at from hp.staff_roles where revoked_at is null and expires_at > now()");
      return { ...account, staff_roles: roles };
    }));

  app.post("/v1/me/sign-out-everywhere", async (request, reply) => {
    await guard.command(request, (q) => q.rows("select hp.sign_out_everywhere()"));
    return reply.status(204).send();
  });

  app.get("/v1/me/capabilities", (request) =>
    guard.read(request, async (q) => {
      const s = await q.one<{ assurance_status: AssuranceLevel; jurisdiction: string }>(
        `select s.assurance_status, p.jurisdiction
         from hp.policy_subjects s join hp.principals p on p.id = s.principal_id`);
      const adultAge = ADULT_AGE[s.jurisdiction as keyof typeof ADULT_AGE];
      const context = { adultAge: adultAge ?? 18, flags: guard.services.flags };
      // An unknown jurisdiction has no reviewed rules, so nobody counts as assured there.
      const subject = subjectFromAttestation(adultAge ? s.assurance_status : "unknown", s.jurisdiction, context.adultAge);
      return {
        policy_version: POLICY_VERSION,
        capabilities: CapabilityName.options.filter((name) => evaluateCapability(subject, name, context).allowed),
        expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      };
    }));
}
