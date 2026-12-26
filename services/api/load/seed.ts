import type { LocalPostgres } from "@herpages/service-db/testing";

/** Invented records at the size of a good first year, written directly because there are millions of them. */
export const SIZE = { people: 20_000, circles: 30, members: 200, posts: 60_000, listings: 3_000, activities: 300, organizations: 40, programs: 120, applications: 30_000, vaults: 8_000, snapshots: 12, objects: 25, notes: 400_000 };

export async function seed(db: LocalPostgres): Promise<void> {
  const run = (sql: string) => db.admin.query(sql);
  // Checks and history triggers are tested elsewhere. Here only the amount matters.
  await run("set session_replication_role = replica");
  await run(`create function pg_temp.id(name text) returns uuid language sql immutable as
    $$ select overlay(overlay(md5(name) placing '4' from 13) placing '8' from 17)::uuid $$`);
  await run(`insert into hp.principals (id, auth_user_id) select pg_temp.id('p' || n), pg_temp.id('a' || n) from generate_series(1, ${SIZE.people}) n`);
  await run(`insert into hp.policy_subjects (id, principal_id, assurance_status, assurance_reference, assessed_at)
    select pg_temp.id('s' || n), pg_temp.id('p' || n), 'adult', 'made-up-' || n, now() from generate_series(1, ${SIZE.people}) n`);
  await run(`insert into hp.notices (purpose, version, text_sha256, is_current, reviewed_by)
    select p, 'load-1', repeat('a', 64), true, 'made-up' from unnest(array['service_account','child_history','encrypted_backup',
      'minor_participation','program_application','adult_community','adult_ai_selected','adult_safety_session']) p on conflict do nothing`);
  await run(`insert into hp.consents (actor_id, subject_id, purpose, notice_version, assurance_reference)
    select pg_temp.id('p' || n), pg_temp.id('s' || n), p, 'load-1', 'made-up-' || n
    from generate_series(1, ${SIZE.people}) n, unnest(array['service_account','encrypted_backup','adult_community','adult_ai_selected','adult_safety_session']) p`);
  await run(`insert into hp.organizations (id, name, verification_state, verified_at) select pg_temp.id('o' || n), 'Made-up foundation ' || n, 'verified', now() from generate_series(1, ${SIZE.organizations}) n`);
  await run(`insert into hp.org_memberships (org_id, principal_id, role) select pg_temp.id('o' || (n % ${SIZE.organizations} + 1)), pg_temp.id('p' || n), 'owner' from generate_series(1, ${SIZE.organizations * 5}) n`);
  await run(`insert into hp.staff_roles (principal_id, role, expires_at) select pg_temp.id('p' || n), r, now() + interval '30 days' from generate_series(1001, 1010) n, unnest(array['editor','moderator']) r`);
  await run(`insert into hp.opportunities (org_id, title, organizer, source_url, application_url, category, countries, mode, eligibility_description, cost_status, deadline, timezone, status, verified_at, next_review_at, is_demo, author_id)
    select pg_temp.id('o' || (n % ${SIZE.organizations} + 1)), 'Made-up course ' || n, 'Made-up foundation', 'https://example.com/' || n, 'https://example.com/apply/' || n, 'learning', '{IN}', 'remote', repeat('Made-up conditions. ', 20), 'free',
      now() + (n % 300 - 60) * interval '1 day', 'Asia/Kolkata', (array['published','published','published','draft','archived'])[n % 5 + 1], now(), now() + interval '90 days', true, pg_temp.id('p' || n % 200 + 1)
    from generate_series(1, ${SIZE.listings}) n`);
  await run(`insert into hp.activities (title, purpose, themes, min_age, minutes, materials, steps, adaptations, source, status, verified_at, next_review_at, author_id)
    select 'Made-up activity ' || n, 'Made-up purpose', '{nature}', 6, 20, 'Nothing', array['Look up.', 'Look again.'], 'Listen instead.', 'Written for a test', 'published', now(), now() + interval '90 days', pg_temp.id('p1001') from generate_series(1, ${SIZE.activities}) n`);
  await run(`insert into hp.programs (id, org_id, title, allowed_fields, state) select pg_temp.id('g' || n), pg_temp.id('o' || (n % ${SIZE.organizations} + 1)), 'Made-up program ' || n, '{display_name}', 'open' from generate_series(1, ${SIZE.programs}) n`);
  await run(`with c as (insert into hp.consents (actor_id, subject_id, purpose, scope_ref, notice_version, assurance_reference)
      select pg_temp.id('p' || (n % ${SIZE.people} + 1)), pg_temp.id('s' || (n % ${SIZE.people} + 1)), 'program_application', pg_temp.id('g' || ((n / ${SIZE.people} * 7 + n) % ${SIZE.programs} + 1)), 'load-1', 'made-up'
      from generate_series(1, ${SIZE.applications}) n returning *)
    insert into hp.applications (program_id, applicant_ref, submitted_by, consent_id, retention_until) select scope_ref, subject_id, actor_id, id, now() + interval '90 days' from c on conflict do nothing`);
  await run(`insert into hp.listing_reports (opportunity_id, reason) select id, 'other' from hp.opportunities, generate_series(1, 3) where status = 'published'`);
  await run("insert into hp.moderation_cover (starts_at, ends_at) values (now() - interval '1 hour', now() + interval '20 hours')");
  await run(`insert into hp.groups (id, name, about, rules, state) select pg_temp.id('c' || n), 'Made-up circle ' || n, 'Made-up talk', 'Be kind to one another.', 'open' from generate_series(1, ${SIZE.circles}) n`);
  await run(`insert into hp.group_members (id, group_id, principal_id, alias) select pg_temp.id('m' || c || '-' || n), pg_temp.id('c' || c), pg_temp.id('p' || n + (c % 3) * 100), 'Name ' || n from generate_series(1, ${SIZE.circles}) c, generate_series(1, ${SIZE.members}) n`);
  await run(`insert into hp.posts (group_id, member_id, body, created_at) select pg_temp.id('c' || (n % ${SIZE.circles} + 1)), pg_temp.id('m' || (n % ${SIZE.circles} + 1) || '-' || (n / ${SIZE.circles} % ${SIZE.members} + 1)), 'Made-up words ' || n, now() - n * interval '20 seconds' from generate_series(1, ${SIZE.posts}) n`);
  await run(`insert into hp.blocks (blocker_id, blocked_id, member_id) select pg_temp.id('p' || n), pg_temp.id('p' || n + 1), pg_temp.id('m3-' || n + 1) from generate_series(1, 199) n`);
  await run(`insert into hp.devices (device_id, principal_id, public_key, signing_key, enrollment_state, enrolled_at) select pg_temp.id('d' || n), pg_temp.id('p' || n), repeat('x', 87), 'made-up-' || n || repeat('y', 80), 'active', now() from generate_series(1, ${SIZE.vaults}) n`);
  await run(`insert into hp.vaults (vault_id, owner_principal_id, subject_id, recovery_key, current_sequence, current_snapshot_id) select pg_temp.id('v' || n), pg_temp.id('p' || n), pg_temp.id('s' || n), repeat('x', 87), ${SIZE.snapshots}, pg_temp.id('n' || n || '-${SIZE.snapshots}') from generate_series(1, ${SIZE.vaults}) n`);
  await run(`insert into hp.vault_grants (vault_id, recipient_device_id, epoch) select pg_temp.id('v' || n), pg_temp.id('d' || n), 1 from generate_series(1, ${SIZE.vaults}) n`);
  await run(`insert into hp.vault_objects (vault_id, object_id, ciphertext_sha256, byte_length, state) select pg_temp.id('v' || n), pg_temp.id('b' || n || '-' || b), repeat('a', 64), 20000, 'stored' from generate_series(1, ${SIZE.vaults}) n, generate_series(1, ${SIZE.objects}) b`);
  await run(`insert into hp.snapshots (snapshot_id, vault_id, sequence, device_id, key_epoch, manifest_object_id, state, bytes, created_at, finalized_at)
    select pg_temp.id('n' || n || '-' || k), pg_temp.id('v' || n), k, pg_temp.id('d' || n), 1, pg_temp.id('b' || n || '-1'), 'finalized', 500000, now() - (${SIZE.snapshots} - k) * interval '1 day', now() from generate_series(1, ${SIZE.vaults}) n, generate_series(1, ${SIZE.snapshots}) k`);
  await run(`insert into hp.snapshot_objects (snapshot_id, vault_id, object_id) select pg_temp.id('n' || n || '-' || k), pg_temp.id('v' || n), pg_temp.id('b' || n || '-' || b)
    from generate_series(1, ${SIZE.vaults}) n, generate_series(1, ${SIZE.snapshots}) k, generate_series(1, 10) b`);
  await run(`insert into hp.audit_events (actor_ref, action_code, resource_ref, occurred_at) select pg_temp.id('p' || (n % ${SIZE.people} + 1)), 'consent.granted', 'principal:' || pg_temp.id('p' || (n % ${SIZE.people} + 1)), now() - n * interval '30 seconds' from generate_series(1, ${SIZE.notes}) n`);
  await run(`insert into hp.outbox_events (event_type, resource_ref, idempotency_key, state) select 'snapshot.finalized', 'vault:' || pg_temp.id('v' || n), 'made-up-' || n, 'done' from generate_series(1, 100000) n`);
  await run(`insert into hp.safety_contacts (owner_id, contact_id, state, answered_at) select pg_temp.id('p' || n), pg_temp.id('p' || n + k), 'accepted', now() from generate_series(1, 15000) n, generate_series(1, 2) k`);
  await run(`insert into hp.safety_sessions (id, owner_id, state, check_in_every, check_in_due, started_at, ends_at, closed_at) select pg_temp.id('w' || n), pg_temp.id('p' || n % 15000 + 1), 'completed', '30 minutes', now(), now() - interval '2 hours', now(), now() from generate_series(1, 60000) n`);
  await run(`insert into hp.session_contacts (session_id, contact_id) select pg_temp.id('w' || n), pg_temp.id('p' || n % 15000 + 2) from generate_series(1, 60000) n`);
  await run("set session_replication_role = origin");
  await run("analyze");
}
