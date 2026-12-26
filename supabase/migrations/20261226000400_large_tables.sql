-- The same rules as before, asked once for each question instead of once for each record.
--
-- A rule that calls a function with the record's own values makes PostgreSQL read the whole
-- table: with 20,000 people her own agreements took seconds. Here everything about the person
-- is worked out first, in a (select ...), and compared with columns that have an index.

create function hp.children_i_guard() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(r.subject_id), '{}') from hp.relationships r
  where r.actor_id = hp.principal_id() and hp.is_guardian_of(r.subject_id)
$$;

create function hp.orgs_with_role(allowed text[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.org_id), '{}') from hp.org_memberships m
  where m.principal_id = hp.principal_id() and hp.has_org_role(m.org_id, allowed)
$$;

create function hp.verified_orgs() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(o.id), '{}') from hp.organizations o where o.verification_state = 'verified'
$$;

-- Programs whose applications this person may read, before each application is checked by itself.
create function hp.programs_to_review() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.id), '{}') from hp.programs p
  where p.org_id = any (hp.orgs_with_role(array['owner','reviewer'])) and hp.is_verified_org(p.org_id)
$$;

-- What hp.open_reports says about one listing, for all of them at once: the editors' queue sorts by it.
create function hp.all_open_reports() returns table (listing uuid, reports jsonb)
language sql stable security definer set search_path = '' as $$
  select x.opportunity_id, jsonb_object_agg(x.reason, x.n) from (
    select r.opportunity_id, r.reason, count(*) as n from hp.listing_reports r
    where (select hp.is_staff('editor')) and r.created_at > coalesce(
      (select max(v.decided_at) from hp.opportunity_reviews v where v.opportunity_id = r.opportunity_id), '-infinity')
    group by r.opportunity_id, r.reason) x
  group by x.opportunity_id
$$;

alter policy own_subject on hp.policy_subjects
  using (principal_id = (select hp.principal_id()) and (select hp.is_active_principal()));
alter policy guardian_sees_child on hp.policy_subjects
  using (id = any ((select hp.children_i_guard())::uuid[]));
alter policy involved on hp.relationships
  using ((select hp.is_active_principal()) and (actor_id = (select hp.principal_id()) or subject_id = (select hp.own_subject())));
alter policy own_receipts on hp.consents
  using ((select hp.is_active_principal()) and (actor_id = (select hp.principal_id())
    or subject_id = (select hp.own_subject()) or subject_id = any ((select hp.children_i_guard())::uuid[])));

alter policy workspace on hp.opportunities
  using ((select hp.is_staff('editor')) or org_id = any ((select hp.orgs_with_role(array['owner','author','reviewer']))::uuid[]));
alter policy member_orgs on hp.organizations
  using (id = any ((select hp.orgs_with_role(array['owner','author','reviewer']))::uuid[]) or (select hp.is_staff('org_verifier')));
alter policy member_list on hp.org_memberships
  using ((principal_id = (select hp.principal_id()) and (select hp.is_active_principal()))
    or org_id = any ((select hp.orgs_with_role(array['owner']))::uuid[]));
alter policy open_programs on hp.programs
  using ((state = 'open' and (select hp.is_active_principal()) and org_id = any ((select hp.verified_orgs())::uuid[]))
    or org_id = any ((select hp.orgs_with_role(array['owner','author','reviewer']))::uuid[]));
alter policy own_applications on hp.applications
  using ((select hp.is_active_principal()) and (applicant_ref = (select hp.own_subject())
    or applicant_ref = any ((select hp.children_i_guard())::uuid[])));
alter policy partner_applications on hp.applications
  using (program_id = any ((select hp.programs_to_review())::uuid[]) and hp.partner_may_read(applications));

alter policy own_devices on hp.devices
  using (principal_id = (select hp.principal_id()) and (select hp.is_active_principal()));
alter policy own_deletions on hp.deletion_jobs
  using (actor_id = (select hp.principal_id()) and (select hp.is_active_principal()));
alter policy own_vaults on hp.vaults
  using (owner_principal_id = (select hp.principal_id()) and (select hp.is_active_principal()));
alter policy involved_delegation on hp.delegations
  using ((select hp.is_active_principal()) and (principal_id = (select hp.principal_id()) or delegate_id = (select hp.principal_id())));
alter policy own_membership on hp.group_members
  using (principal_id = (select hp.principal_id()) and (select hp.is_active_principal()));
alter policy circles on hp.groups
  using ((state in ('open','paused') and (select hp.connected()) and (kind = 'circle' or hp.in_group(id)))
    or (kind = 'circle' and (select hp.is_staff('moderator'))));
alter policy involved_contact on hp.safety_contacts
  using ((select hp.is_active_principal()) and (owner_id = (select hp.principal_id()) or contact_id = (select hp.principal_id())));
alter policy desk on hp.activities using ((select hp.is_staff('editor')));
alter policy desk_revisions on hp.activity_revisions using ((select hp.is_staff('editor')));
alter policy desk_reviews on hp.activity_reviews using ((select hp.is_staff('editor')));

create index on hp.applications (applicant_ref);
create index on hp.delegations (principal_id);
create index on hp.safety_contacts (contact_id) where state <> 'ended';
create index on hp.safety_sessions (owner_id, started_at desc);
create index on hp.session_contacts (contact_id);
create index on hp.entitlements (payer_id);
create index on hp.entitlements (offered_to) where offered_to is not null;
create index on hp.mentorships (mentee_id);
create index on hp.mentors (principal_id);
create index on hp.posts (member_id);
create index on hp.blocks (blocked_id);
create index on hp.notifications (principal_id);
create index on hp.audit_events (occurred_at);
create index on hp.programs (state) where state = 'open';
-- The order in which everybody reads the published list.
create index on hp.opportunities ((coalesce(deadline, 'infinity'::timestamptz)), id) where status = 'published';

revoke execute on all functions in schema hp from public;
grant execute on function hp.children_i_guard(), hp.orgs_with_role(text[]), hp.programs_to_review(),
  hp.all_open_reports() to hp_user;
grant execute on function hp.verified_orgs() to hp_user;
