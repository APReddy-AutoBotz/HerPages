-- Plans, limits and the optional AI helper (HP-022, HP-017).
--
-- Paying changes limits and nothing else: not who owns anything, and never what somebody
-- else can read. Export, deletion and official help do not depend on a plan.
-- For the AI helper this database keeps counts and codes, never a question or an answer.

do $$ begin
  -- Adapter for an approved store or payment provider, checked and connected separately.
  if not exists (select 1 from pg_roles where rolname = 'hp_billing') then
    create role hp_billing nologin noinherit nobypassrls; end if;
end $$;
grant usage on schema hp to hp_billing;

create table hp.plans (
  code text primary key check (code ~ '^[a-z_]{3,30}$'),
  backup_bytes bigint not null check (backup_bytes >= 0),
  assistance_per_month int not null check (assistance_per_month >= 0)
);
-- Placeholder limits. Prices are not decided and are not stored.
insert into hp.plans values ('free', 1073741824, 10), ('personal', 10737418240, 60), ('family_seat', 10737418240, 60);

create table hp.entitlements (
  id uuid primary key default gen_random_uuid(),
  payer_id uuid not null references hp.principals(id),
  -- Who has the use of it. Null until that person accepts.
  holder_id uuid references hp.principals(id),
  offered_to uuid references hp.principals(id),
  plan text not null references hp.plans(code) check (plan <> 'free'),
  source text not null check (source in ('app_store','play_store','invoice')),
  external_sha256 text not null unique check (external_sha256 ~ '^[a-f0-9]{64}$'),
  paid_until timestamptz not null,
  -- After a failed payment nothing changes for this long.
  grace_until timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  check (grace_until >= paid_until)
);
create unique index one_plan_each on hp.entitlements (holder_id) where ended_at is null;

create function hp.plan_of(who uuid) returns hp.plans
language sql stable security definer set search_path = '' as $$
  select p.* from hp.plans p where p.code = coalesce(
    (select e.plan from hp.entitlements e where e.holder_id = who and e.ended_at is null and e.grace_until > now() limit 1), 'free')
$$;

-- The room for backups follows the plan. Going over only stops new uploads.
create function hp.apply_quota(who uuid) returns void
language sql security definer set search_path = '' as $$
  update hp.vaults set quota_bytes = (hp.plan_of(who)).backup_bytes where owner_principal_id = who
$$;
create function hp.on_vault_created() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.quota_bytes := (hp.plan_of(new.owner_principal_id)).backup_bytes;
  return new;
end $$;
create trigger vault_quota before insert or update of owner_principal_id on hp.vaults
  for each row execute function hp.on_vault_created();

create function hp.on_entitlement_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.holder_id is not null then
    perform hp.apply_quota(new.holder_id);
    perform hp.emit('entitlement.changed', 'entitlement:' || new.id, 'entitlement.changed:' || gen_random_uuid());
  end if;
  return null;
end $$;
create trigger entitlement_changed after insert or update on hp.entitlements
  for each row execute function hp.on_entitlement_changed();

-- One message from the payment provider, already checked by its adapter. Repeats and late
-- arrivals are harmless: a paid period only ever moves forward, except when it is refunded.
create function hp.record_payment(payer uuid, wanted_plan text, from_source text, external_ref text, until timestamptz, grace_days int default 14)
returns uuid language plpgsql security definer set search_path = '' as $$
declare made hp.entitlements; reference text := encode(sha256(convert_to(from_source || ':' || external_ref, 'UTF8')), 'hex');
begin
  if not hp.is_assured_adult(payer) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if until is null or until > now() + interval '400 days' or grace_days not between 0 and 60 then perform hp.deny('VALIDATION_ERROR'); end if;
  insert into hp.entitlements (payer_id, holder_id, plan, source, external_sha256, paid_until, grace_until)
    values (payer, case when wanted_plan = 'personal' then payer end, wanted_plan, from_source, reference, until, until + make_interval(days => grace_days))
    on conflict (external_sha256) do update
      set paid_until = greatest(hp.entitlements.paid_until, excluded.paid_until),
          grace_until = greatest(hp.entitlements.grace_until, excluded.grace_until)
      where hp.entitlements.payer_id = payer and hp.entitlements.ended_at is null
    returning * into made;
  if made.id is null then perform hp.deny('CONFLICT'); end if;
  perform hp.audit('entitlement.paid', 'entitlement:' || made.id);
  return made.id;
exception
  when unique_violation then perform hp.deny('CONFLICT');
  when check_violation or foreign_key_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.record_refund(from_source text, external_ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare which uuid;
begin
  update hp.entitlements set ended_at = now()
    where external_sha256 = encode(sha256(convert_to(from_source || ':' || external_ref, 'UTF8')), 'hex') and ended_at is null returning id into which;
  if which is not null then perform hp.audit('entitlement.refunded', 'entitlement:' || which); end if;
end $$;

-- A payer can offer a seat. The other person decides, and the payer learns only that it is in use.
create function hp.offer_seat(which uuid, who uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  if not hp.is_assured_adult(who) then perform hp.deny('VALIDATION_ERROR'); end if;
  update hp.entitlements set offered_to = who
    where id = which and payer_id = me and plan = 'family_seat' and holder_id is null and ended_at is null;
  if not found then perform hp.deny('FORBIDDEN'); end if;
end $$;
create function hp.answer_seat(which uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  if accept then
    update hp.entitlements set holder_id = me, offered_to = null where id = which and offered_to = me and holder_id is null and ended_at is null;
  else
    update hp.entitlements set holder_id = null, offered_to = null where id = which and me in (offered_to, holder_id) and plan = 'family_seat';
    perform hp.apply_quota(me);
  end if;
  if not found and accept then perform hp.deny('FORBIDDEN'); end if;
exception when unique_violation then perform hp.deny('CONFLICT');
end $$;

create function hp.my_plan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := hp.actor(); p hp.plans := hp.plan_of(me); e hp.entitlements;
begin
  select * into e from hp.entitlements x where x.holder_id = me and x.ended_at is null and x.grace_until > now();
  return jsonb_build_object('plan', p.code, 'backup_bytes', p.backup_bytes, 'assistance_per_month', p.assistance_per_month,
    'assistance_used', hp.assistance_used(me), 'paid_until', e.paid_until, 'grace_until', case when e.paid_until < now() then e.grace_until end,
    'always_included', jsonb_build_array('private_pages', 'encrypted_copy', 'export', 'deletion', 'official_help'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'plan', x.plan)) from hp.entitlements x
      where x.offered_to = me and x.ended_at is null), '[]'),
    'paid_by_you', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'plan', x.plan, 'in_use', x.holder_id is not null, 'paid_until', x.paid_until))
      from hp.entitlements x where x.payer_id = me and x.ended_at is null), '[]'));
end $$;

create function hp.run_plan_work() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update hp.entitlements set ended_at = now() where ended_at is null and grace_until <= now();
  get diagnostics n = row_count;
  -- The answer never came back. Assume it was charged.
  update hp.assistance_requests set state = 'failed', outcome_code = 'lost', cost_micros = reserved_micros
    where state in ('reserved','sent') and created_at < now() - interval '10 minutes';
  return n;
end $$;

create function hp.on_payer_deleted() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.account_status = 'deleted' and old.account_status <> 'deleted' then
    update hp.entitlements set holder_id = null, offered_to = null where new.id in (holder_id, offered_to) and payer_id <> new.id;
    update hp.entitlements set ended_at = now() where payer_id = new.id and ended_at is null;
  end if;
  return null;
end $$;
create trigger payer_deleted after update of account_status on hp.principals
  for each row execute function hp.on_payer_deleted();

-- ------------------------------------------------------------ AI helper ----
create table hp.assistance_requests (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references hp.principals(id),
  consent_id uuid not null references hp.consents(id),
  purpose text not null check (purpose in ('explain_opportunity','plan_goal')),
  template_version text not null check (length(template_version) between 1 and 40),
  model text not null check (length(model) between 1 and 80),
  state text not null default 'reserved' check (state in ('reserved','sent','answered','refused','failed')),
  outcome_code text check (outcome_code ~ '^[a-z_]{2,40}$'),
  reserved_micros bigint not null check (reserved_micros > 0),
  cost_micros bigint,
  input_tokens int,
  output_tokens int,
  created_at timestamptz not null default now()
);
create index on hp.assistance_requests (principal_id, created_at);
create index on hp.assistance_requests (created_at);

-- The most the whole service may spend in a month, in millionths of a US dollar.
create table hp.assistance_budget (
  only_one boolean primary key default true check (only_one),
  monthly_micros bigint not null check (monthly_micros >= 0)
);
insert into hp.assistance_budget (monthly_micros) values (0);

create function hp.set_assistance_budget(micros bigint) returns void
language sql security definer set search_path = '' as $$ update hp.assistance_budget set monthly_micros = micros $$;

create function hp.assistance_used(who uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from hp.assistance_requests r where r.principal_id = who and r.state in ('reserved','sent','answered')
    and r.created_at >= date_trunc('month', now())
$$;

-- Permission and money are settled before a provider hears anything. `about` is the person
-- the request concerns: only the adult asking, about themselves. A child, a relative or an
-- unknown record is refused, whoever asks.
create function hp.reserve_assistance(about uuid, why text, template text, with_model text, most_micros bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); receipt uuid; budget bigint; made uuid;
begin
  if about is distinct from hp.own_subject() then perform hp.deny('FORBIDDEN'); end if;
  if not hp.is_assured_adult(me) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if not hp.has_consent(about, 'adult_ai_selected') then perform hp.deny('CONSENT_REQUIRED'); end if;
  select c.id into receipt from hp.consents c where c.subject_id = about and c.purpose = 'adult_ai_selected' and c.state = 'active';
  -- One at a time through here, so two requests cannot both take the last of the budget.
  select b.monthly_micros into budget from hp.assistance_budget b for update;
  if hp.assistance_used(me) >= (hp.plan_of(me)).assistance_per_month then perform hp.deny('RATE_LIMITED'); end if;
  if most_micros + (select coalesce(sum(coalesce(r.cost_micros, r.reserved_micros)), 0) from hp.assistance_requests r
      where r.created_at >= date_trunc('month', now())) > budget then perform hp.deny('RATE_LIMITED'); end if;
  insert into hp.assistance_requests (principal_id, consent_id, purpose, template_version, model, reserved_micros)
    values (me, receipt, why, template, with_model, most_micros) returning id into made;
  return made;
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- Right before the provider is called. A repeated request finds nothing left to send.
create function hp.send_assistance(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update hp.assistance_requests set state = 'sent' where id = which and principal_id = hp.actor() and state = 'reserved';
  if not found then perform hp.deny('CONFLICT'); end if;
end $$;

create function hp.finish_assistance(which uuid, result text, code text, micros bigint, tokens_in int, tokens_out int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update hp.assistance_requests set state = result, outcome_code = code, cost_micros = micros, input_tokens = tokens_in, output_tokens = tokens_out
    where id = which and principal_id = hp.actor() and state = 'sent';
  if not found then perform hp.deny('CONFLICT'); end if;
end $$;

-- ------------------------------------------------- row-level security ----
alter table hp.plans enable row level security;
alter table hp.entitlements enable row level security;
alter table hp.assistance_requests enable row level security;
alter table hp.assistance_budget enable row level security;
-- No grants: a person's plan comes from hp.my_plan(), and nobody reads the others.

revoke execute on all functions in schema hp from public;
grant execute on function hp.my_plan(), hp.offer_seat(uuid, uuid), hp.answer_seat(uuid, boolean),
  hp.reserve_assistance(uuid, text, text, text, bigint), hp.send_assistance(uuid), hp.finish_assistance(uuid, text, text, bigint, int, int) to hp_user;
grant execute on function hp.run_plan_work() to hp_worker;
grant execute on function hp.record_payment(uuid, text, text, text, timestamptz, int), hp.record_refund(text, text) to hp_billing;
grant execute on function hp.set_assistance_budget(bigint) to hp_operator;
