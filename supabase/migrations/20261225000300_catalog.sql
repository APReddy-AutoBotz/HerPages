-- Organizations, source-backed opportunities and separation of duties.
-- FR-028, FR-029, FR-031, FR-033. The author of a listing can never approve it.

create table hp.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),
  verification_state text not null default 'pending'
    check (verification_state in ('pending','verified','suspended')),
  verified_at timestamptz,
  verified_by uuid references hp.principals(id),
  created_at timestamptz not null default now(),
  check (verification_state <> 'verified' or verified_at is not null)
);

create table hp.org_memberships (
  org_id uuid not null references hp.organizations(id),
  principal_id uuid not null references hp.principals(id),
  role text not null check (role in ('owner','author','reviewer')),
  status text not null default 'active' check (status in ('active','revoked')),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (org_id, principal_id)
);
create index on hp.org_memberships (principal_id, status);

create table hp.opportunities (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references hp.organizations(id),
  title text not null check (length(title) between 1 and 180),
  organizer text not null check (length(organizer) between 1 and 180),
  source_url text not null check (source_url ~ '^https://[^\s/@]+(/\S*)?$' and length(source_url) <= 2000),
  application_url text not null check (application_url ~ '^https://[^\s/@]+(/\S*)?$' and length(application_url) <= 2000),
  category text not null check (category in ('learning','scholarship','career','event','volunteering','mentoring')),
  countries text[] not null check (cardinality(countries) between 1 and 60),
  mode text not null check (mode in ('remote','onsite','hybrid')),
  min_age int check (min_age between 0 and 120),
  max_age int check (max_age between 0 and 120),
  eligibility_description text not null check (length(eligibility_description) between 1 and 2000),
  cost_status text not null check (cost_status in ('free','paid','unknown')),
  deadline timestamptz,
  timezone text not null check (length(timezone) between 1 and 60),
  status text not null default 'draft'
    check (status in ('draft','under_review','published','suspended','expired','archived')),
  verified_at timestamptz,
  next_review_at timestamptz,
  is_demo boolean not null default false,
  revision int not null default 1,
  author_id uuid not null references hp.principals(id),
  updated_at timestamptz not null default now(),
  check (min_age is null or max_age is null or min_age <= max_age),
  check (status <> 'published' or (verified_at is not null and next_review_at is not null))
);
create index on hp.opportunities (status, deadline, id);
create index on hp.opportunities (org_id, status, deadline);
create index on hp.opportunities (status, next_review_at);

-- What was decided about which revision, by whom and why. Never public.
create table hp.opportunity_reviews (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references hp.opportunities(id),
  revision int not null,
  reviewer_id uuid not null references hp.principals(id),
  decision text not null check (decision in ('published','changes_requested','suspended','archived')),
  reason text not null check (length(reason) between 3 and 1000),
  decided_at timestamptz not null default now()
);
create index on hp.opportunity_reviews (opportunity_id, decided_at);

-- Every revision as it stood, so an editor can see what changed since approval.
create table hp.opportunity_revisions (
  opportunity_id uuid not null references hp.opportunities(id),
  revision int not null,
  content jsonb not null,
  author_id uuid not null references hp.principals(id),
  created_at timestamptz not null default now(),
  primary key (opportunity_id, revision)
);

create table hp.catalog_revisions (
  id bigint generated always as identity primary key,
  published_at timestamptz not null default now(),
  reason text not null
);

-- -------------------------------------------------------------- checks ----
create function hp.has_org_role(org uuid, allowed text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select hp.is_active_principal() and exists (
    select 1 from hp.org_memberships m
    where m.org_id = org and m.principal_id = hp.principal_id()
      and m.status = 'active' and m.role = any (allowed))
$$;

create function hp.is_verified_org(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from hp.organizations o where o.id = org and o.verification_state = 'verified')
$$;

create function hp.bump_catalog(why text) returns void
language sql security definer set search_path = '' as $$
  insert into hp.catalog_revisions (reason) values (why)
$$;

-- ------------------------------------------------------- organizations ----
create function hp.register_organization(org_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); made uuid;
begin
  if not hp.is_assured_adult(me) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if (select count(*) from hp.org_memberships m join hp.organizations o on o.id = m.org_id
      where m.principal_id = me and m.role = 'owner' and o.verification_state = 'pending') >= 3
    then perform hp.deny('RATE_LIMITED'); end if;
  insert into hp.organizations (name) values (btrim(org_name)) returning id into made;
  insert into hp.org_memberships (org_id, principal_id, role) values (made, me, 'owner');
  perform hp.audit('organization.registered', 'organization:' || made);
  return made;
end $$;

create function hp.decide_organization(org uuid, outcome text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); changed int;
begin
  if not hp.is_staff('org_verifier') then perform hp.deny('FORBIDDEN'); end if;
  if outcome not in ('verified','suspended') then perform hp.deny('VALIDATION_ERROR'); end if;
  -- Nobody verifies an organization they belong to.
  if exists (select 1 from hp.org_memberships where org_id = org and principal_id = me) then
    perform hp.deny('FORBIDDEN'); end if;
  update hp.organizations set verification_state = outcome,
    verified_at = case when outcome = 'verified' then now() else verified_at end,
    verified_by = me where id = org;
  if not found then perform hp.deny('FORBIDDEN'); end if;
  if outcome = 'suspended' then
    update hp.opportunities set status = 'suspended', updated_at = now()
      where org_id = org and status in ('published','under_review');
    get diagnostics changed = row_count;
    if changed > 0 then perform hp.bump_catalog('organization_suspended'); end if;
  end if;
  perform hp.audit('organization.decided', 'organization:' || org, outcome);
end $$;

create function hp.set_org_member(org uuid, who uuid, wanted text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  if not hp.has_org_role(org, array['owner']) then perform hp.deny('FORBIDDEN'); end if;
  if wanted not in ('owner','author','reviewer') then perform hp.deny('VALIDATION_ERROR'); end if;
  if not hp.is_assured_adult(who) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if who = me then perform hp.deny('CONFLICT'); end if;
  insert into hp.org_memberships (org_id, principal_id, role) values (org, who, wanted)
    on conflict (org_id, principal_id) do update
      set role = excluded.role, status = 'active', revoked_at = null, granted_at = now();
  perform hp.audit('organization.member_set', 'organization:' || org, wanted);
end $$;

create function hp.revoke_org_member(org uuid, who uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  if not (hp.has_org_role(org, array['owner']) or who = me) then perform hp.deny('FORBIDDEN'); end if;
  -- An organization always keeps an owner.
  perform 1 from hp.org_memberships where org_id = org for update;
  if not exists (select 1 from hp.org_memberships
      where org_id = org and role = 'owner' and status = 'active' and principal_id <> who) then
    perform hp.deny('CONFLICT'); end if;
  update hp.org_memberships set status = 'revoked', revoked_at = now()
    where org_id = org and principal_id = who and status = 'active';
  if not found then perform hp.deny('CONFLICT'); end if;
  perform hp.audit('organization.member_revoked', 'organization:' || org);
  perform hp.emit('organization.member_revoked', 'organization:' || org,
    'organization.member_revoked:' || gen_random_uuid());
end $$;

-- -------------------------------------------------------- opportunities ----
create function hp.may_edit(o hp.opportunities) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when o.org_id is null then hp.is_staff('editor')
    else hp.has_org_role(o.org_id, array['owner','author']) end
$$;

-- Creates (listing is null) or changes a listing. A change to something already
-- published takes it out of the catalog until an editor has looked again.
create function hp.save_opportunity(org uuid, listing uuid, expected_revision int, content jsonb)
returns hp.opportunities language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); o hp.opportunities; n hp.opportunities;
  was_public boolean := false;
begin
  if listing is null then
    if org is null then
      if not hp.is_staff('editor') then perform hp.deny('FORBIDDEN'); end if;
    elsif not hp.has_org_role(org, array['owner','author']) then perform hp.deny('FORBIDDEN');
    end if;
  else
    select * into o from hp.opportunities where id = listing for update;
    if o.id is null or not hp.may_edit(o) or o.org_id is distinct from org then
      perform hp.deny('FORBIDDEN'); end if;
    if o.revision is distinct from expected_revision or o.status = 'archived' then
      perform hp.deny('CONFLICT'); end if;
    was_public := o.status = 'published';
  end if;

  n := jsonb_populate_record(null::hp.opportunities, jsonb_build_object(
    'title', btrim(content->>'title'), 'organizer', btrim(content->>'organizer'),
    'source_url', content->>'source_url', 'application_url', content->>'application_url',
    'category', content->>'category', 'countries', content->'countries', 'mode', content->>'mode',
    'min_age', content->'eligibility'->'min_age', 'max_age', content->'eligibility'->'max_age',
    'eligibility_description', content->'eligibility'->>'description',
    'cost_status', content->>'cost_status', 'deadline', content->'deadline',
    'timezone', content->>'timezone', 'is_demo', coalesce(content->'is_demo', 'false'::jsonb)));
  if exists (select 1 from unnest(n.countries) c where c !~ '^[A-Z]{2}$')
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = n.timezone) then
    perform hp.deny('VALIDATION_ERROR'); end if;

  if listing is null then
    insert into hp.opportunities (org_id, title, organizer, source_url, application_url, category,
      countries, mode, min_age, max_age, eligibility_description, cost_status, deadline, timezone,
      is_demo, author_id)
    values (org, n.title, n.organizer, n.source_url, n.application_url, n.category, n.countries,
      n.mode, n.min_age, n.max_age, n.eligibility_description, n.cost_status, n.deadline, n.timezone,
      n.is_demo, me) returning * into o;
  else
    update hp.opportunities set title = n.title, organizer = n.organizer, source_url = n.source_url,
      application_url = n.application_url, category = n.category, countries = n.countries,
      mode = n.mode, min_age = n.min_age, max_age = n.max_age,
      eligibility_description = n.eligibility_description, cost_status = n.cost_status,
      deadline = n.deadline, timezone = n.timezone, is_demo = n.is_demo, author_id = me,
      revision = revision + 1, status = case when was_public then 'under_review' else 'draft' end,
      verified_at = null, next_review_at = null, updated_at = now()
    where id = listing returning * into o;
    if was_public then perform hp.bump_catalog('listing_changed'); end if;
  end if;
  insert into hp.opportunity_revisions (opportunity_id, revision, content, author_id)
    values (o.id, o.revision, content, me);
  perform hp.audit('opportunity.saved', 'opportunity:' || o.id);
  return o;
exception when check_violation or not_null_violation or invalid_text_representation
  or datetime_field_overflow or invalid_datetime_format or numeric_value_out_of_range then
  perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.submit_opportunity(listing uuid, expected_revision int) returns hp.opportunities
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); o hp.opportunities;
begin
  select * into o from hp.opportunities where id = listing for update;
  if o.id is null or not hp.may_edit(o) then perform hp.deny('FORBIDDEN'); end if;
  if o.org_id is not null and not hp.is_verified_org(o.org_id) then perform hp.deny('FORBIDDEN'); end if;
  if o.revision is distinct from expected_revision or o.status <> 'draft' then
    perform hp.deny('CONFLICT'); end if;
  update hp.opportunities set status = 'under_review', updated_at = now()
    where id = listing returning * into o;
  perform hp.audit('opportunity.submitted', 'opportunity:' || o.id);
  return o;
end $$;

create function hp.decide_opportunity(
  listing uuid, expected_revision int, outcome text, why text, review_in_days int default 30
) returns hp.opportunities language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); o hp.opportunities; was_public boolean;
begin
  if not hp.is_staff('editor') then perform hp.deny('FORBIDDEN'); end if;
  if outcome not in ('published','changes_requested','suspended','archived')
     or length(btrim(coalesce(why, ''))) < 3 or review_in_days not between 1 and 180 then
    perform hp.deny('VALIDATION_ERROR'); end if;
  select * into o from hp.opportunities where id = listing for update;
  if o.id is null then perform hp.deny('FORBIDDEN'); end if;
  if o.revision is distinct from expected_revision then perform hp.deny('CONFLICT'); end if;
  was_public := o.status = 'published';

  if outcome = 'published' then
    -- Four eyes: not anyone who wrote any revision, nor anyone from that organization.
    if exists (select 1 from hp.opportunity_revisions r where r.opportunity_id = o.id and r.author_id = me)
       or exists (select 1 from hp.org_memberships m where m.org_id = o.org_id and m.principal_id = me) then
      perform hp.deny('FORBIDDEN'); end if;
    if o.org_id is not null and not hp.is_verified_org(o.org_id) then perform hp.deny('FORBIDDEN'); end if;
    if o.status <> 'under_review' then perform hp.deny('CONFLICT'); end if;
    if o.deadline is not null and o.deadline <= now() then perform hp.deny('VALIDATION_ERROR'); end if;
    update hp.opportunities set status = 'published', verified_at = now(), updated_at = now(),
      next_review_at = least(now() + make_interval(days => review_in_days),
                             coalesce(o.deadline, 'infinity'::timestamptz))
      where id = listing returning * into o;
  elsif outcome = 'changes_requested' then
    if o.status <> 'under_review' then perform hp.deny('CONFLICT'); end if;
    update hp.opportunities set status = 'draft', updated_at = now() where id = listing returning * into o;
  else
    update hp.opportunities set status = outcome, updated_at = now() where id = listing returning * into o;
  end if;
  insert into hp.opportunity_reviews (opportunity_id, revision, reviewer_id, decision, reason)
    values (o.id, o.revision, me, outcome, btrim(why));
  if was_public or outcome = 'published' then perform hp.bump_catalog(outcome); end if;
  perform hp.audit('opportunity.decided', 'opportunity:' || o.id, outcome);
  return o;
end $$;

-- ------------------------------------------------- row-level security ----
alter table hp.organizations enable row level security;
alter table hp.org_memberships enable row level security;
alter table hp.opportunities enable row level security;
alter table hp.opportunity_reviews enable row level security;
alter table hp.opportunity_revisions enable row level security;
alter table hp.catalog_revisions enable row level security;

-- The public sees published listings and nothing about who wrote or checked them. The
-- deadline is part of the rule, so a listing stops being offered at that moment even
-- if the background job is late.
grant select (id, title, organizer, source_url, application_url, category, countries, mode,
  min_age, max_age, eligibility_description, cost_status, deadline, timezone, status, verified_at, is_demo)
  on hp.opportunities to hp_public;
create policy published on hp.opportunities for select to hp_public
  using (status = 'published' and (deadline is null or deadline > now()));
grant select on hp.catalog_revisions to hp_public;
create policy catalog_version on hp.catalog_revisions for select to hp_public using (true);

grant select on hp.opportunities, hp.opportunity_reviews, hp.opportunity_revisions to hp_user;
create policy workspace on hp.opportunities for select to hp_user
  using (hp.is_staff('editor') or (org_id is not null and hp.has_org_role(org_id, array['owner','author','reviewer'])));
create policy workspace_reviews on hp.opportunity_reviews for select to hp_user
  using (exists (select 1 from hp.opportunities o where o.id = opportunity_id));
create policy workspace_revisions on hp.opportunity_revisions for select to hp_user
  using (exists (select 1 from hp.opportunities o where o.id = opportunity_id));

grant select (id, name, verification_state, verified_at, created_at) on hp.organizations to hp_user;
create policy member_orgs on hp.organizations for select to hp_user
  using (hp.has_org_role(id, array['owner','author','reviewer']) or hp.is_staff('org_verifier'));
grant select on hp.org_memberships to hp_user;
create policy member_list on hp.org_memberships for select to hp_user
  using ((principal_id = hp.principal_id() and hp.is_active_principal())
    or hp.has_org_role(org_id, array['owner']));

-- PostgreSQL lets everyone run a new function unless told otherwise.
revoke execute on all functions in schema hp from public;
grant execute on function hp.has_org_role(uuid, text[]), hp.is_verified_org(uuid),
  hp.register_organization(text), hp.decide_organization(uuid, text),
  hp.set_org_member(uuid, uuid, text), hp.revoke_org_member(uuid, uuid),
  hp.save_opportunity(uuid, uuid, int, jsonb), hp.submit_opportunity(uuid, int),
  hp.decide_opportunity(uuid, int, text, text, int) to hp_user;
