import { randomUUID } from "node:crypto";
import type { LocalPostgres } from "./local-postgres.js";

/** Made-up accounts for tests. No names, birthdays or addresses: the service has none. */
export interface TestPerson {
  authId: string;
  principal: string;
  subject: string;
  assurance: string;
}

export const NOTICE = "test-1";

export async function publishNotices(db: LocalPostgres): Promise<void> {
  await db.admin.query(
    `insert into hp.notices (purpose, version, text_sha256, is_current, reviewed_by)
     select p, $1, repeat('a', 64), true, 'synthetic test' from unnest(array['service_account','child_history',
       'encrypted_backup','minor_participation','program_application','adult_community','adult_ai_selected',
       'adult_safety_session']) p`,
    [NOTICE],
  );
}

export async function newPerson(
  db: LocalPostgres,
  age: "adult" | "minor" | "unknown" = "adult",
): Promise<TestPerson> {
  const authId = randomUUID();
  const { id: principal } = await db.api.asPublic((q) =>
    q.one<{ id: string }>("select hp.open_account($1) as id", [authId]),
  );
  const { id: subject } = await db.api.asUser(principal, (q) =>
    q.one<{ id: string }>("select hp.own_subject() as id"),
  );
  const assurance = `synthetic-${randomUUID()}`;
  if (age !== "unknown") {
    await db.privileged.asAssuranceAdapter((q) =>
      q.rows("select hp.record_age_assurance($1, $2, $3)", [subject, age, assurance]),
    );
  }
  return { authId, principal, subject, assurance };
}

export interface TestFamily {
  guardian: TestPerson;
  child: string;
  relationship: string;
  evidence: string;
}

export async function newFamily(db: LocalPostgres): Promise<TestFamily> {
  const guardian = await newPerson(db);
  const { id: relationship } = await db.api.asUser(guardian.principal, (q) =>
    q.one<{ id: string }>("select hp.propose_guardianship() as id"),
  );
  const { subject_id: child } = await db.api.asUser(guardian.principal, (q) =>
    q.one<{ subject_id: string }>("select subject_id from hp.relationships where id = $1", [relationship]),
  );
  const evidence = `synthetic-${randomUUID()}`;
  await db.privileged.asAssuranceAdapter(async (q) => {
    await q.rows("select hp.record_age_assurance($1, 'minor', $2)", [child, `synthetic-${randomUUID()}`]);
    await q.rows("select hp.verify_guardianship($1, true, $2)", [relationship, evidence]);
  });
  return { guardian, child, relationship, evidence };
}

export async function makeStaff(db: LocalPostgres, person: TestPerson, role: string): Promise<string> {
  const { id } = await db.privileged.asOperator((q) =>
    q.one<{ id: string }>("select hp.grant_staff_role($1, $2, 30) as id", [person.principal, role]),
  );
  return id;
}

export async function newOrganization(db: LocalPostgres, verified = true) {
  const owner = await newPerson(db);
  const { id } = await db.api.asUser(owner.principal, (q) =>
    q.one<{ id: string }>("select hp.register_organization('Made-up Foundation') as id"),
  );
  if (verified) {
    const verifier = await newPerson(db);
    await makeStaff(db, verifier, "org_verifier");
    await db.api.asUser(verifier.principal, (q) =>
      q.rows("select hp.decide_organization($1, 'verified')", [id]),
    );
  }
  return { id, owner };
}

export function activity(changes: Record<string, unknown> = {}) {
  return {
    title: "Made-up cloud watching", purpose: "Look up for a while.", themes: ["nature", "science"], min_age: 6, max_age: null, minutes: 20,
    materials: "A window or a garden.", steps: ["Choose a cloud.", "Watch it until it changes."], adaptations: "Listen to the wind instead.",
    safety: "Never look straight at the Sun.", source: "Written for a test", ...changes,
  };
}

export function listing(changes: Record<string, unknown> = {}) {
  return {
    title: "Made-up science camp",
    organizer: "Made-up Foundation",
    source_url: "https://example.com/camp",
    application_url: "https://example.com/camp/apply",
    category: "learning",
    countries: ["IN"],
    mode: "remote",
    eligibility: { min_age: 14, max_age: 18, description: "Made-up eligibility" },
    cost_status: "free",
    deadline: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    timezone: "Asia/Kolkata",
    is_demo: true,
    ...changes,
  };
}
