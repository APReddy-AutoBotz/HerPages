-- Devices, notifications, deletion, tombstones and the worker's narrow commands.
-- FR-050, FR-051, FR-053, FR-054.

create table hp.devices (
  device_id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references hp.principals(id),
  -- Public key only. The matching private key never leaves the phone.
  public_key text not null check (length(public_key) between 40 and 200),
  enrollment_state text not null default 'pending'
    check (enrollment_state in ('pending','active','revoked')),
  enrolled_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check ((enrollment_state = 'revoked') = (revoked_at is not null))
);
create index on hp.devices (principal_id, enrollment_state);

create table hp.notification_tokens (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references hp.principals(id),
  device_id uuid references hp.devices(device_id),
  encrypted_token bytea not null check (octet_length(encrypted_token) between 29 and 4096),
  purpose text not null default 'service' check (purpose = 'service'),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index on hp.notification_tokens (principal_id) where revoked_at is null;

-- A notification has a kind and no words. The text on a locked screen is one fixed,
-- generic sentence chosen by the worker, so there is nowhere to put anything private.
create table hp.notifications (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references hp.principals(id),
  kind text not null check (kind in ('account','application','review')),
  -- Sent only while this consent still stands.
  consent_id uuid references hp.consents(id),
  state text not null default 'queued'
    check (state in ('queued','transport_accepted','acknowledged','failed','cancelled')),
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  drop_after timestamptz not null default now() + interval '2 days',
  idempotency_key text not null unique
);
create index on hp.notifications (state, created_at);

create table hp.legal_holds (
  id uuid primary key default gen_random_uuid(),
  resource_ref text not null,
  reason_code text not null check (reason_code ~ '^[a-z_]{3,40}$'),
  placed_at timestamptz not null default now(),
  released_at timestamptz
);
create index on hp.legal_holds (resource_ref) where released_at is null;

create table hp.deletion_jobs (
  request_id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references hp.principals(id),
  class text not null check (class in ('account','vault_backup','application','community_content')),
  resource_id uuid not null,
  status text not null default 'accepted'
    check (status in ('accepted','processing','completed','held','failed')),
  hold_reason text,
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);
create unique index deletion_one_open on hp.deletion_jobs (class, resource_id)
  where status <> 'completed';

-- What has ended for good. Exported separately from ordinary backups and applied again
-- after a restore, so an old backup cannot bring back an account or a permission.
create table hp.tombstones (
  kind text not null check (kind in ('principal','application','consent','relationship',
    'device','org_member','staff_role')),
  resource_id uuid not null,
  other_id uuid not null default '00000000-0000-0000-0000-000000000000',
  ended_at timestamptz not null default now(),
  primary key (kind, resource_id, other_id)
);

create table hp.idempotency_keys (
  principal_id uuid not null references hp.principals(id),
  route text not null,
  key text not null check (length(key) between 8 and 128),
  body_sha256 text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (principal_id, route, key)
);

create unlogged table hp.rate_counters (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null,
  primary key (bucket, window_start)
);

-- ----------------------------------------------------------- tombstones ----
create function hp.remember_end() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  case tg_table_name
    when 'consents' then
      if new.state = 'withdrawn' then
        insert into hp.tombstones (kind, resource_id) values ('consent', new.id) on conflict do nothing; end if;
    when 'relationships' then
      if new.state in ('suspended','revoked') then
        insert into hp.tombstones (kind, resource_id) values ('relationship', new.id) on conflict do nothing;
      elsif new.state = 'active' then
        delete from hp.tombstones where kind = 'relationship' and resource_id = new.id; end if;
    when 'devices' then
      if new.enrollment_state = 'revoked' then
        insert into hp.tombstones (kind, resource_id) values ('device', new.device_id) on conflict do nothing; end if;
    when 'org_memberships' then
      if new.status = 'revoked' then
        insert into hp.tombstones (kind, resource_id, other_id)
          values ('org_member', new.org_id, new.principal_id) on conflict do nothing;
      else delete from hp.tombstones where kind = 'org_member'
          and resource_id = new.org_id and other_id = new.principal_id; end if;
    when 'staff_roles' then
      if new.revoked_at is not null then
        insert into hp.tombstones (kind, resource_id) values ('staff_role', new.id) on conflict do nothing; end if;
  end case;
  return null;
end $$;
create trigger remember_end after update on hp.consents for each row execute function hp.remember_end();
create trigger remember_end after update on hp.relationships for each row execute function hp.remember_end();
create trigger remember_end after update on hp.devices for each row execute function hp.remember_end();
create trigger remember_end after insert or update on hp.org_memberships for each row execute function hp.remember_end();
create trigger remember_end after update on hp.staff_roles for each row execute function hp.remember_end();

-- ------------------------------------------------------------- deletion ----
create function hp.on_hold(resource text) returns text
language sql stable security definer set search_path = '' as $$
  select reason_code from hp.legal_holds where resource_ref = resource and released_at is null limit 1
$$;

create function hp.request_deletion(what text, resource uuid) returns hp.deletion_jobs
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); job hp.deletion_jobs; d record;
begin
  if what = 'account' then
    if resource <> me then perform hp.deny('FORBIDDEN'); end if;
  elsif what = 'application' then
    if not exists (select 1 from hp.applications a where a.id = resource
        and (a.applicant_ref = hp.own_subject() or hp.is_guardian_of(a.applicant_ref))) then
      perform hp.deny('FORBIDDEN'); end if;
  else perform hp.deny('FORBIDDEN');
  end if;

  select * into job from hp.deletion_jobs where class = what and resource_id = resource and status <> 'completed';
  if job.request_id is not null then return job; end if;
  insert into hp.deletion_jobs (actor_id, class, resource_id) values (me, what, resource) returning * into job;
  perform hp.audit('deletion.requested', 'deletion:' || job.request_id);
  perform hp.emit('deletion.requested', 'deletion:' || job.request_id, 'deletion.requested:' || job.request_id);
  -- Access ends now; erasing follows.
  if what = 'account' then
    update hp.principals set account_status = 'deleting', tokens_valid_after = now() where id = me;
    update hp.notification_tokens set revoked_at = now() where principal_id = me and revoked_at is null;
  else perform hp.withdraw_application(resource);
  end if;
  return job;
end $$;

create function hp.purge_account(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare subject uuid; r record;
begin
  select id into subject from hp.policy_subjects where principal_id = who;
  for r in update hp.consents set state = 'withdrawn', withdrawn_at = now()
      where state = 'active' and (actor_id = who or subject_id = subject) returning id loop
    perform hp.emit('consent.withdrawn', 'consent:' || r.id, 'consent.withdrawn:' || r.id);
  end loop;
  delete from hp.application_fields f using hp.applications a
    where a.id = f.application_id and (a.applicant_ref = subject or a.submitted_by = who);
  delete from hp.applications where applicant_ref = subject or submitted_by = who;
  update hp.relationships set state = 'revoked'
    where state <> 'revoked' and (actor_id = who or subject_id = subject);
  update hp.staff_roles set revoked_at = now() where principal_id = who and revoked_at is null;
  update hp.org_memberships set status = 'revoked', revoked_at = now()
    where principal_id = who and status = 'active';
  -- An organization nobody owns any more stops publishing.
  update hp.organizations o set verification_state = 'suspended'
    where exists (select 1 from hp.org_memberships m where m.org_id = o.id and m.principal_id = who)
      and not exists (select 1 from hp.org_memberships m
        where m.org_id = o.id and m.role = 'owner' and m.status = 'active');
  update hp.opportunities p set status = 'suspended', updated_at = now()
    from hp.organizations o where o.id = p.org_id and o.verification_state = 'suspended'
      and p.status in ('published','under_review');
  if found then perform hp.bump_catalog('organization_suspended'); end if;
  delete from hp.notifications where principal_id = who;
  delete from hp.notification_tokens where principal_id = who;
  update hp.devices set enrollment_state = 'revoked', revoked_at = now()
    where principal_id = who and enrollment_state <> 'revoked';
  delete from hp.idempotency_keys where principal_id = who;
  update hp.policy_subjects set principal_id = null, assurance_status = 'unknown',
    assurance_reference = null, next_transition_at = null where id = subject;
  update hp.principals set auth_user_id = null, account_status = 'deleted' where id = who;
  insert into hp.tombstones (kind, resource_id) values ('principal', who) on conflict do nothing;
end $$;

create function hp.process_deletion(job_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare job hp.deletion_jobs; hold text;
begin
  select * into job from hp.deletion_jobs where request_id = job_id for update;
  if job.request_id is null then return 'missing'; end if;
  if job.status = 'completed' then return 'completed'; end if;
  hold := coalesce(hp.on_hold('principal:' || job.actor_id), hp.on_hold(job.class || ':' || job.resource_id));
  if hold is not null then
    update hp.deletion_jobs set status = 'held', hold_reason = hold where request_id = job_id;
    return 'held';
  end if;
  if job.class = 'account' then perform hp.purge_account(job.resource_id);
  elsif job.class = 'application' then
    delete from hp.application_fields where application_id = job.resource_id;
    delete from hp.applications where id = job.resource_id;
    insert into hp.tombstones (kind, resource_id) values ('application', job.resource_id) on conflict do nothing;
  else return 'failed';
  end if;
  update hp.deletion_jobs set status = 'completed', completed_at = now(), hold_reason = null
    where request_id = job_id;
  perform hp.audit('deletion.completed', 'deletion:' || job_id);
  perform hp.emit('deletion.completed', 'deletion:' || job_id, 'deletion.completed:' || job_id);
  return 'completed';
end $$;

-- The sign-in account to remove at the provider before the rest is erased. Nothing comes
-- back while a legal hold applies, or once it is gone.
create function hp.deletion_sign_in(job_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.auth_user_id from hp.deletion_jobs j join hp.principals p on p.id = j.resource_id
  where j.request_id = job_id and j.class = 'account' and j.status <> 'completed'
    and hp.on_hold('principal:' || j.actor_id) is null and hp.on_hold('account:' || j.resource_id) is null
$$;

-- Run once after restoring a backup and before anyone can sign in.
create function hp.reapply_tombstones() returns int
language plpgsql security definer set search_path = '' as $$
declare t record; n int := 0; hit int;
begin
  for t in select * from hp.tombstones order by ended_at loop
    hit := 0;
    case t.kind
      when 'principal' then
        if exists (select 1 from hp.principals where id = t.resource_id and account_status <> 'deleted') then
          perform hp.purge_account(t.resource_id); hit := 1; end if;
      when 'application' then
        delete from hp.application_fields where application_id = t.resource_id;
        delete from hp.applications where id = t.resource_id; get diagnostics hit = row_count;
      when 'consent' then
        update hp.consents set state = 'withdrawn', withdrawn_at = t.ended_at
          where id = t.resource_id and state = 'active'; get diagnostics hit = row_count;
      when 'relationship' then
        update hp.relationships set state = 'suspended'
          where id = t.resource_id and state = 'active'; get diagnostics hit = row_count;
      when 'device' then
        update hp.devices set enrollment_state = 'revoked', revoked_at = t.ended_at
          where device_id = t.resource_id and enrollment_state <> 'revoked'; get diagnostics hit = row_count;
      when 'org_member' then
        update hp.org_memberships set status = 'revoked', revoked_at = t.ended_at
          where org_id = t.resource_id and principal_id = t.other_id and status = 'active';
        get diagnostics hit = row_count;
      when 'staff_role' then
        update hp.staff_roles set revoked_at = t.ended_at
          where id = t.resource_id and revoked_at is null; get diagnostics hit = row_count;
    end case;
    n := n + hit;
  end loop;
  perform hp.audit('restore.tombstones_applied', 'count:' || n);
  return n;
end $$;

create function hp.place_hold(resource text, reason text) returns uuid
language sql security definer set search_path = '' as $$
  insert into hp.legal_holds (resource_ref, reason_code) values (resource, reason) returning id
$$;
create function hp.release_hold(hold uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare ref text; j record;
begin
  update hp.legal_holds set released_at = now() where id = hold and released_at is null returning resource_ref into ref;
  if ref is null then perform hp.deny('CONFLICT'); end if;
  for j in update hp.deletion_jobs set status = 'accepted' where status = 'held'
      and ('principal:' || actor_id = ref or class || ':' || resource_id = ref) returning request_id loop
    perform hp.emit('deletion.requested', 'deletion:' || j.request_id, 'deletion.requested:' || hold || ':' || j.request_id);
  end loop;
end $$;

-- --------------------------------------------------------------- export ----
-- Everything the service holds about the person asking. Answers to applications come
-- back encrypted; the API, which holds that key, opens them for their owner only.
create function hp.export_account() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); mine uuid := hp.own_subject(); body jsonb;
begin
  select jsonb_build_object(
    'account', (select to_jsonb(x) from (select id, account_status, jurisdiction, created_at from hp.principals where id = me) x),
    'age_assurance', (select to_jsonb(x) from (select assurance_status, assessed_at from hp.policy_subjects where id = mine) x),
    'consents', coalesce((select jsonb_agg(to_jsonb(c) - 'assurance_reference' order by c.granted_at) from hp.consents c
      where c.actor_id = me or c.subject_id = mine), '[]'),
    'relationships', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'role', r.role, 'state', r.state, 'created_at', r.created_at))
      from hp.relationships r where r.actor_id = me or r.subject_id = mine), '[]'),
    'organizations', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'role', m.role, 'status', m.status))
      from hp.org_memberships m join hp.organizations o on o.id = m.org_id where m.principal_id = me), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('device_id', d.device_id, 'state', d.enrollment_state, 'created_at', d.created_at))
      from hp.devices d where d.principal_id = me), '[]'),
    'applications', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'program', p.title, 'state', a.state,
        'submitted_at', a.submitted_at, 'answers', (select coalesce(jsonb_object_agg(f.field_name, encode(f.encrypted_value, 'base64')), '{}')
          from hp.application_fields f where f.application_id = a.id)))
      from hp.applications a join hp.programs p on p.id = a.program_id where a.applicant_ref = mine), '[]')
  ) into body;
  perform hp.audit('privacy.exported', 'principal:' || me);
  return body;
end $$;

-- -------------------------------------------------------------- devices ----
create function hp.register_push_token(device uuid, token bytea) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); made uuid;
begin
  if not exists (select 1 from hp.devices where device_id = device and principal_id = me and enrollment_state = 'active')
    then perform hp.deny('FORBIDDEN'); end if;
  update hp.notification_tokens set revoked_at = now() where device_id = device and revoked_at is null;
  insert into hp.notification_tokens (principal_id, device_id, encrypted_token)
    values (me, device, token) returning id into made;
  return made;
end $$;

create function hp.revoke_device(device uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  perform 1 from hp.devices where device_id = device and principal_id = me for update;
  if not found then perform hp.deny('FORBIDDEN'); end if;
  update hp.devices set enrollment_state = 'revoked', revoked_at = now()
    where device_id = device and enrollment_state <> 'revoked';
  if found then
    update hp.notification_tokens set revoked_at = now() where device_id = device and revoked_at is null;
    -- Every sign-in made so far has to be made again, including on the lost phone.
    update hp.principals set tokens_valid_after = now() where id = me;
    perform hp.audit('device.revoked', 'device:' || device);
    perform hp.emit('device.revoked', 'device:' || device, 'device.revoked:' || device);
  end if;
  return device;
end $$;

-- ------------------------------------------------- idempotency and rate ----
-- Returns the earlier answer when this exact command already ran. The unique row makes
-- a simultaneous duplicate wait for the first to finish.
create function hp.begin_command(on_route text, with_key text, digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); k hp.idempotency_keys;
begin
  insert into hp.idempotency_keys (principal_id, route, key, body_sha256)
    values (me, on_route, with_key, digest) on conflict do nothing;
  if found then return null; end if;
  select * into k from hp.idempotency_keys where principal_id = me and route = on_route and key = with_key;
  if k.body_sha256 <> digest or k.response is null then perform hp.deny('CONFLICT'); end if;
  return k.response;
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;
create function hp.finish_command(on_route text, with_key text, answer jsonb) returns void
language sql security definer set search_path = '' as $$
  update hp.idempotency_keys set response = answer
    where principal_id = hp.principal_id() and route = on_route and key = with_key
$$;

create function hp.take_slot(in_bucket text, allowed int, seconds int) returns boolean
language sql security definer set search_path = '' as $$
  insert into hp.rate_counters as c (bucket, window_start, hits)
    values (in_bucket, to_timestamp(floor(extract(epoch from now()) / seconds) * seconds), 1)
    on conflict (bucket, window_start) do update set hits = c.hits + 1
    returning hits <= allowed
$$;

-- --------------------------------------------------------------- worker ----
create function hp.claim_events(how_many int, lease_seconds int)
returns table (event_id uuid, event_type text, resource_ref text, idempotency_key text, attempts int, lease_token uuid)
language sql security definer set search_path = '' as $$
  update hp.outbox_events e set state = 'leased', attempts = e.attempts + 1,
    lease_token = gen_random_uuid(), lease_until = now() + make_interval(secs => lease_seconds)
  where e.event_id in (
    select o.event_id from hp.outbox_events o
    where (o.state = 'pending' and o.next_attempt_at <= now())
       or (o.state = 'leased' and o.lease_until < now())
    order by o.occurred_at limit least(how_many, 50) for update skip locked)
  returning e.event_id, e.event_type, e.resource_ref, e.idempotency_key, e.attempts, e.lease_token
$$;

-- Only the current holder of the lease can finish an event. A worker that was slow and
-- lost its lease gets false back and must not report success.
create function hp.finish_event(which uuid, lease uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update hp.outbox_events set state = 'done', lease_token = null, lease_until = null
    where event_id = which and state = 'leased' and lease_token = lease;
  return found;
end $$;

create function hp.fail_event(which uuid, lease uuid, code text, max_attempts int default 8) returns text
language plpgsql security definer set search_path = '' as $$
declare now_state text;
begin
  update hp.outbox_events set
    state = case when attempts >= max_attempts and event_type not like 'deletion.%' then 'dead' else 'pending' end,
    -- Doubling delay with jitter, at most six hours. A deletion is never given up on.
    next_attempt_at = now() + make_interval(secs => least(21600, 15 * power(2, least(attempts, 12))) * (0.5 + random() / 2)),
    last_error_code = code, lease_token = null, lease_until = null
    where event_id = which and state = 'leased' and lease_token = lease returning state into now_state;
  return now_state;
end $$;

create function hp.notify(who uuid, about text, on_consent uuid, key text) returns void
language sql security definer set search_path = '' as $$
  insert into hp.notifications (principal_id, kind, consent_id, idempotency_key)
  values (who, about, on_consent, key) on conflict (idempotency_key) do nothing
$$;

create function hp.cancel_notifications_for(consent uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update hp.notifications set state = 'cancelled' where consent_id = consent and state = 'queued';
  get diagnostics n = row_count; return n;
end $$;

-- Hands over one notification to send, after checking permission again right now.
create function hp.next_notification()
returns table (id uuid, kind text, encrypted_token bytea)
language plpgsql security definer set search_path = '' as $$
declare n hp.notifications; token bytea;
begin
  loop
    select * into n from hp.notifications q where q.state = 'queued' order by q.created_at
      limit 1 for update skip locked;
    if n.id is null then return; end if;
    select t.encrypted_token into token from hp.notification_tokens t
      join hp.devices d on d.device_id = t.device_id and d.enrollment_state = 'active'
      join hp.principals p on p.id = t.principal_id and p.account_status = 'active'
      where t.principal_id = n.principal_id and t.revoked_at is null
      order by t.created_at desc limit 1;
    if token is null or n.drop_after < now() or (n.consent_id is not null
        and not exists (select 1 from hp.consents c where c.id = n.consent_id and c.state = 'active')) then
      update hp.notifications q set state = 'cancelled' where q.id = n.id;
      continue;
    end if;
    -- Marked before sending: a crash can lose a reminder but can never send it twice.
    update hp.notifications q set state = 'failed', attempts = q.attempts + 1 where q.id = n.id;
    return query select n.id, n.kind, token;
    return;
  end loop;
end $$;
create function hp.notification_accepted(which uuid) returns void
language sql security definer set search_path = '' as $$
  update hp.notifications set state = 'transport_accepted' where id = which and state = 'failed'
$$;

-- Time-based housekeeping. Safe to run at any moment and any number of times.
create function hp.run_due_work() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare expired int := 0; due int := 0; purged int; r record;
begin
  for r in update hp.opportunities set status = 'expired', updated_at = now()
      where status = 'published' and deadline <= now() returning id, revision loop
    expired := expired + 1;
    perform hp.emit('opportunity.expired', 'opportunity:' || r.id, 'opportunity.expired:' || r.id || ':' || r.revision);
  end loop;
  -- Not checked in time means not offered: back to an editor.
  for r in update hp.opportunities set status = 'under_review', updated_at = now()
      where status = 'published' and next_review_at <= now() returning id, next_review_at loop
    due := due + 1;
    perform hp.emit('catalog.review_due', 'opportunity:' || r.id,
      'catalog.review_due:' || r.id || ':' || extract(epoch from r.next_review_at)::bigint);
  end loop;
  if expired + due > 0 then perform hp.bump_catalog('schedule'); end if;
  delete from hp.application_fields f using hp.applications a
    where a.id = f.application_id and a.retention_until <= now();
  delete from hp.applications where retention_until <= now();
  get diagnostics purged = row_count;
  delete from hp.idempotency_keys where created_at < now() - interval '1 day';
  delete from hp.rate_counters where window_start < now() - interval '1 day';
  delete from hp.outbox_events where state = 'done' and occurred_at < now() - interval '30 days';
  return jsonb_build_object('expired', expired, 'review_due', due, 'applications_purged', purged);
end $$;

create function hp.queue_health() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('waiting', count(*) filter (where state in ('pending','leased')),
    'dead', count(*) filter (where state = 'dead'),
    'oldest_waiting_seconds', coalesce(extract(epoch from now() - min(occurred_at) filter (where state in ('pending','leased')))::int, 0))
  from hp.outbox_events
$$;

-- ------------------------------------------------- row-level security ----
alter table hp.devices enable row level security;
alter table hp.notification_tokens enable row level security;
alter table hp.notifications enable row level security;
alter table hp.legal_holds enable row level security;
alter table hp.deletion_jobs enable row level security;
alter table hp.tombstones enable row level security;
alter table hp.idempotency_keys enable row level security;
alter table hp.rate_counters enable row level security;

grant select (device_id, principal_id, enrollment_state, enrolled_at, revoked_at, created_at) on hp.devices to hp_user;
create policy own_devices on hp.devices for select to hp_user
  using (principal_id = hp.principal_id() and hp.is_active_principal());
grant select (request_id, actor_id, class, resource_id, status, requested_at, completed_at) on hp.deletion_jobs to hp_user;
create policy own_deletions on hp.deletion_jobs for select to hp_user
  using (actor_id = hp.principal_id() and hp.is_active_principal());

-- PostgreSQL lets everyone run a new function unless told otherwise.
revoke execute on all functions in schema hp from public;
grant execute on function hp.request_deletion(text, uuid), hp.export_account(),
  hp.register_push_token(uuid, bytea), hp.revoke_device(uuid),
  hp.begin_command(text, text, text), hp.finish_command(text, text, jsonb) to hp_user;
grant execute on function hp.take_slot(text, int, int) to hp_public, hp_user;
grant execute on function hp.claim_events(int, int), hp.finish_event(uuid, uuid),
  hp.fail_event(uuid, uuid, text, int), hp.process_deletion(uuid),
  hp.deletion_sign_in(uuid), hp.cancel_notifications_for(uuid),
  hp.next_notification(), hp.notification_accepted(uuid), hp.run_due_work(), hp.queue_health() to hp_worker;
grant execute on function hp.reapply_tombstones(), hp.place_hold(text, text), hp.release_hold(uuid) to hp_operator;
