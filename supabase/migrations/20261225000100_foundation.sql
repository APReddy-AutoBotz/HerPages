-- HerPages service database: roles, identity, audit, outbox.
--
-- Everything lives in schema `hp`, which Supabase's automatic data API does not
-- expose. The only way in is the HerPages API and worker. Private Pages have no
-- table here, on purpose (DATA_MODEL.md section 6).
--
-- Two layers protect every row:
--   1. row-level security decides what a signed-in person can read;
--   2. every change goes through a function that re-checks authority itself.
-- No role used by the API can update these tables directly.

create schema hp;
revoke all on schema hp from public;

do $$
declare r text;
begin
  -- hp_public:    anonymous catalog reader
  -- hp_user:      a signed-in person; the API sets hp.principal_id per transaction
  -- hp_worker:    background jobs, narrower than an administrator
  -- hp_assurance: adapter for an approved age and relationship assurance provider
  -- hp_operator:  grants staff roles, legal holds; used by a person, never by the API
  foreach r in array array['hp_public','hp_user','hp_worker','hp_assurance','hp_operator'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit nobypassrls', r);
    end if;
  end loop;
  -- The API and the worker log in as these and must SET ROLE for each transaction.
  -- They get LOGIN and a password outside version control.
  foreach r in array array['hp_api_login','hp_worker_login'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit nobypassrls', r);
    end if;
  end loop;
end $$;

-- The API cannot act as the assurance adapter or an operator; those connect separately.
grant hp_public, hp_user to hp_api_login;
grant hp_worker to hp_worker_login;
grant usage on schema hp to hp_public, hp_user, hp_worker, hp_assurance, hp_operator;

-- ---------------------------------------------------------------- errors ----
-- SQLSTATE class HP maps one-to-one to the API error codes.
create function hp.deny(code text) returns void language plpgsql immutable
set search_path = '' as $$
begin
  case code
    when 'FORBIDDEN' then raise exception 'FORBIDDEN' using errcode = 'HP403';
    when 'ASSURANCE_REQUIRED' then raise exception 'ASSURANCE_REQUIRED' using errcode = 'HP428';
    when 'CONSENT_REQUIRED' then raise exception 'CONSENT_REQUIRED' using errcode = 'HP451';
    when 'CONFLICT' then raise exception 'CONFLICT' using errcode = 'HP409';
    when 'VALIDATION_ERROR' then raise exception 'VALIDATION_ERROR' using errcode = 'HP422';
    when 'INTEGRITY_FAILURE' then raise exception 'INTEGRITY_FAILURE' using errcode = 'HP460';
    when 'RATE_LIMITED' then raise exception 'RATE_LIMITED' using errcode = 'HP429';
    else raise exception 'unknown denial %', code;
  end case;
end $$;

-- -------------------------------------------------------------- identity ----
create table hp.principals (
  id uuid primary key default gen_random_uuid(),
  -- Null once the account is deleted: receipts keep an opaque id, nothing else.
  auth_user_id uuid unique,
  account_status text not null default 'active'
    check (account_status in ('active','suspended','deleting','deleted')),
  jurisdiction text not null default 'IN' check (jurisdiction ~ '^[A-Z]{2}$'),
  -- Access tokens issued before this moment are refused, whatever their expiry.
  tokens_valid_after timestamptz not null default '-infinity',
  created_at timestamptz not null default now(),
  check (account_status = 'deleted' or auth_user_id is not null)
);

-- The person a policy decision is about. A child has a subject and no principal.
create table hp.policy_subjects (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid unique references hp.principals(id),
  assurance_status text not null default 'unknown'
    check (assurance_status in ('adult','minor','unknown','disputed')),
  assurance_reference text,
  -- When adulthood must be re-assessed. Never a birthday, never shown publicly.
  next_transition_at timestamptz,
  policy_version text not null default 'draft-1',
  assessed_at timestamptz,
  created_at timestamptz not null default now(),
  check (assurance_status not in ('adult','minor') or assurance_reference is not null)
);

create table hp.staff_roles (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references hp.principals(id),
  role text not null check (role in ('editor','org_verifier','moderator','privacy')),
  granted_at timestamptz not null default now(),
  -- Privileged access always ends by itself.
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at <= granted_at + interval '180 days')
);
create index on hp.staff_roles (principal_id, role);

-- ----------------------------------------------------------------- audit ----
create table hp.audit_events (
  event_id uuid primary key default gen_random_uuid(),
  actor_ref uuid,
  action_code text not null check (action_code ~ '^[a-z_]+\.[a-z_]+$'),
  resource_ref text not null check (length(resource_ref) <= 120),
  result text not null default 'ok' check (result ~ '^[a-z_]{1,40}$'),
  policy_version text not null default 'draft-1',
  occurred_at timestamptz not null default now()
);
create index on hp.audit_events (resource_ref, occurred_at);

-- ---------------------------------------------------------------- outbox ----
create table hp.outbox_events (
  event_id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in (
    'consent.withdrawn','relationship.suspended','device.revoked','snapshot.created',
    'snapshot.finalized','snapshot.failed','catalog.review_due','opportunity.expired',
    'deletion.requested','deletion.completed','organization.member_revoked',
    'moderation.case_opened','entitlement.changed')),
  schema_version text not null default '1.0',
  occurred_at timestamptz not null default now(),
  -- "kind:uuid". There is no payload column, so no private text can travel here.
  resource_ref text not null check (resource_ref ~ '^[a-z_]+:[0-9a-f-]{36}$'),
  policy_version text not null default 'draft-1',
  idempotency_key text not null unique check (length(idempotency_key) between 8 and 128),
  state text not null default 'pending' check (state in ('pending','leased','done','dead')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  last_error_code text check (last_error_code ~ '^[A-Z_]{1,40}$')
);
create index on hp.outbox_events (state, next_attempt_at);

-- --------------------------------------------------------- session helpers ----
create function hp.principal_id() returns uuid language sql stable
set search_path = '' as $$
  select nullif(current_setting('hp.principal_id', true), '')::uuid
$$;

-- The acting account, or a refusal. Every command starts here.
create function hp.actor() returns uuid language plpgsql stable security definer
set search_path = '' as $$
declare me uuid := hp.principal_id();
begin
  if me is null or not exists (
    select 1 from hp.principals p where p.id = me and p.account_status = 'active'
  ) then perform hp.deny('FORBIDDEN'); end if;
  return me;
end $$;

create function hp.is_active_principal() returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from hp.principals p
    where p.id = hp.principal_id() and p.account_status = 'active')
$$;

create function hp.is_staff(wanted text) returns boolean language sql stable security definer
set search_path = '' as $$
  select hp.is_active_principal() and exists (
    select 1 from hp.staff_roles s
    where s.principal_id = hp.principal_id() and s.role = wanted
      and s.revoked_at is null and s.expires_at > now())
$$;

create function hp.own_subject() returns uuid language sql stable security definer
set search_path = '' as $$
  select s.id from hp.policy_subjects s where s.principal_id = hp.principal_id()
$$;

create function hp.is_assured_adult(who uuid) returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from hp.policy_subjects s join hp.principals p on p.id = s.principal_id
    where p.id = who and p.account_status = 'active' and s.assurance_status = 'adult')
$$;

create function hp.audit(action text, resource text, outcome text default 'ok') returns void
language sql security definer set search_path = '' as $$
  insert into hp.audit_events (actor_ref, action_code, resource_ref, result)
  values (hp.principal_id(), action, resource, outcome)
$$;

create function hp.emit(kind text, resource text, key text) returns void
language sql security definer set search_path = '' as $$
  insert into hp.outbox_events (event_type, resource_ref, idempotency_key)
  values (kind, resource, key) on conflict (idempotency_key) do nothing
$$;

-- ----------------------------------------------------- opening an account ----
-- Called by the API after it has verified the sign-in token. Returns nothing about
-- anyone else. A deleted account's sign-in does not quietly revive it: it gets a
-- new, empty account with unknown age.
create function hp.open_account(auth_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare found uuid;
begin
  if auth_user is null then perform hp.deny('VALIDATION_ERROR'); end if;
  insert into hp.principals (auth_user_id) values (auth_user)
    on conflict (auth_user_id) do nothing returning id into found;
  if found is null then
    select id into found from hp.principals where auth_user_id = auth_user;
  else
    insert into hp.policy_subjects (principal_id) values (found);
    perform hp.audit('account.opened', 'principal:' || found);
  end if;
  return found;
end $$;

-- What the API needs to refuse a stale token. Not readable for anyone else's id
-- without already holding that person's verified token.
create function hp.session_state(auth_user uuid)
returns table (principal_id uuid, account_status text, tokens_valid_after timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.account_status, p.tokens_valid_after
  from hp.principals p where p.auth_user_id = auth_user
$$;

create function hp.sign_out_everywhere() returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  update hp.principals set tokens_valid_after = now() where id = me;
  perform hp.audit('session.revoked_all', 'principal:' || me);
end $$;

-- -------------------------------------------------------------- operator ----
create function hp.grant_staff_role(who uuid, wanted text, days int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare made uuid;
begin
  if days is null or days not between 1 and 180 then perform hp.deny('VALIDATION_ERROR'); end if;
  if not hp.is_assured_adult(who) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  insert into hp.staff_roles (principal_id, role, expires_at)
    values (who, wanted, now() + make_interval(days => days)) returning id into made;
  perform hp.audit('staff.granted', 'staff_role:' || made);
  return made;
end $$;

create function hp.revoke_staff_role(grant_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update hp.staff_roles set revoked_at = now() where id = grant_id and revoked_at is null;
  if not found then perform hp.deny('CONFLICT'); end if;
  perform hp.audit('staff.revoked', 'staff_role:' || grant_id);
end $$;

-- ------------------------------------------------- row-level security ----
alter table hp.principals enable row level security;
alter table hp.policy_subjects enable row level security;
alter table hp.staff_roles enable row level security;
alter table hp.audit_events enable row level security;
alter table hp.outbox_events enable row level security;

grant select (id, account_status, jurisdiction, created_at) on hp.principals to hp_user;
create policy own_account on hp.principals for select to hp_user
  using (id = hp.principal_id() and account_status = 'active');

grant select (id, principal_id, assurance_status, policy_version, assessed_at)
  on hp.policy_subjects to hp_user;
create policy own_subject on hp.policy_subjects for select to hp_user
  using (principal_id = hp.principal_id() and hp.is_active_principal());

grant select (id, principal_id, role, expires_at, revoked_at) on hp.staff_roles to hp_user;
create policy own_staff_role on hp.staff_roles for select to hp_user
  using (principal_id = hp.principal_id() and hp.is_active_principal());

-- audit_events and outbox_events have no policy and no grant: nobody using the API reads them.

-- PostgreSQL lets everyone run a new function unless told otherwise.
revoke execute on all functions in schema hp from public;
grant execute on function hp.principal_id(), hp.actor(), hp.is_active_principal(),
  hp.is_staff(text), hp.own_subject() to hp_user;
grant execute on function hp.sign_out_everywhere() to hp_user;
grant execute on function hp.open_account(uuid), hp.session_state(uuid) to hp_public;
grant execute on function hp.grant_staff_role(uuid, text, int), hp.revoke_staff_role(uuid)
  to hp_operator;
