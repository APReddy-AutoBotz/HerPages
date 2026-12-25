-- Check-ins with trusted people, for adults only (HP-021).
--
-- A person starts a session, chooses who hears about it and for how long, and it ends by
-- itself. Nobody else can start one, extend one or look afterwards. If a position is
-- shared, her phone locks it for each contact's phone; the service holds only the newest
-- locked note and cannot read it. Nothing here calls the police or promises help.

alter table hp.notifications drop constraint notifications_kind_check;
alter table hp.notifications add constraint notifications_kind_check
  check (kind in ('account','application','review','check_in'));

-- As before, with check-ins ahead of everything else.
create or replace function hp.next_notification()
returns table (id uuid, kind text, encrypted_token bytea)
language plpgsql security definer set search_path = '' as $$
declare n hp.notifications; token bytea;
begin
  loop
    select * into n from hp.notifications q where q.state = 'queued' order by (q.kind = 'check_in') desc, q.created_at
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

create table hp.safety_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references hp.principals(id),
  contact_id uuid not null references hp.principals(id),
  state text not null default 'invited' check (state in ('invited','accepted','ended')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  check (owner_id <> contact_id)
);
create unique index one_safety_contact on hp.safety_contacts (owner_id, contact_id) where state <> 'ended';

create table hp.safety_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references hp.principals(id),
  state text not null default 'active' check (state in
    ('active','awaiting_response','contacts_alerted','completed','expired','cancelled')),
  check_in_every interval not null check (check_in_every between interval '10 minutes' and interval '4 hours'),
  check_in_due timestamptz not null,
  shares_position boolean not null default false,
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  closed_at timestamptz,
  alerted_at timestamptz,
  check (ends_at <= started_at + interval '12 hours')
);
create unique index one_live_session on hp.safety_sessions (owner_id)
  where state in ('active','awaiting_response','contacts_alerted');

create table hp.session_contacts (
  session_id uuid not null references hp.safety_sessions(id) on delete cascade,
  contact_id uuid not null references hp.principals(id),
  -- The message to this person, once there is one. Its own row says how far it got.
  notification_id uuid references hp.notifications(id) on delete set null,
  seen_at timestamptz,
  acknowledged_at timestamptz,
  primary key (session_id, contact_id)
);

-- One locked note for each contact's phone, replaced by the next. There is no track.
create table hp.session_notes (
  session_id uuid not null references hp.safety_sessions(id) on delete cascade,
  device_id uuid not null references hp.devices(device_id),
  sealed text not null check (length(sealed) between 60 and 2000),
  received_at timestamptz not null default now(),
  primary key (session_id, device_id)
);

create function hp.require_safety(me uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not hp.is_assured_adult(me) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if not hp.has_consent((select s.id from hp.policy_subjects s where s.principal_id = me), 'adult_safety_session')
    then perform hp.deny('CONSENT_REQUIRED'); end if;
end $$;

-- ------------------------------------------------------------- contacts ----
create function hp.invite_safety_contact(who uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); made uuid;
begin
  perform hp.require_safety(me);
  if who = me or not hp.is_assured_adult(who) or hp.blocked_between(me, who) then perform hp.deny('VALIDATION_ERROR'); end if;
  if (select count(*) from hp.safety_contacts c where c.owner_id = me and c.state <> 'ended') >= 5 then perform hp.deny('CONFLICT'); end if;
  insert into hp.safety_contacts (owner_id, contact_id) values (me, who) returning id into made;
  perform hp.audit('safety.contact_invited', 'safety_contact:' || made);
  return made;
exception when unique_violation then perform hp.deny('CONFLICT');
end $$;

-- The contact says yes themselves. Either person can end it, and neither has to say why.
create function hp.answer_safety_contact(which uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); c hp.safety_contacts;
begin
  select * into c from hp.safety_contacts where id = which for update;
  if c.id is null or me not in (c.owner_id, c.contact_id) then perform hp.deny('FORBIDDEN'); end if;
  if accept then
    if me <> c.contact_id then perform hp.deny('FORBIDDEN'); end if;
    if c.state <> 'invited' then perform hp.deny('CONFLICT'); end if;
    update hp.safety_contacts set state = 'accepted', answered_at = now() where id = which;
  else
    update hp.safety_contacts set state = 'ended', answered_at = now() where id = which and state <> 'ended';
    delete from hp.session_notes n using hp.safety_sessions s, hp.devices d
      where n.session_id = s.id and s.owner_id = c.owner_id and d.device_id = n.device_id and d.principal_id = c.contact_id;
    delete from hp.session_contacts x using hp.safety_sessions s
      where x.session_id = s.id and s.owner_id = c.owner_id and x.contact_id = c.contact_id;
  end if;
  perform hp.audit('safety.contact_answered', 'safety_contact:' || which, case when accept then 'accepted' else 'ended' end);
end $$;

-- ------------------------------------------------------------- sessions ----
-- When the background worker last looked for missed check-ins. If it stops, nobody would be
-- told, so nothing new starts and a running check-in says so.
create table hp.safety_watch (only_row boolean primary key default true check (only_row), looked_at timestamptz);
insert into hp.safety_watch values (true, null);
alter table hp.safety_watch enable row level security;
create function hp.is_watching() returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select looked_at > now() - interval '2 minutes' from hp.safety_watch), false)
$$;

create function hp.start_safety_session(contacts uuid[], minutes int, every_minutes int, with_position boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); made uuid; chosen int;
begin
  perform hp.require_safety(me);
  if not hp.is_watching() then raise exception 'DEPENDENCY_UNAVAILABLE' using errcode = 'HP503'; end if;
  if minutes not between 10 and 720 or every_minutes not between 10 and 240 or minutes is null or every_minutes is null
    then perform hp.deny('VALIDATION_ERROR'); end if;
  insert into hp.safety_sessions (owner_id, check_in_every, check_in_due, shares_position, ends_at)
    values (me, make_interval(mins => every_minutes), now() + make_interval(mins => least(every_minutes, minutes)), with_position, now() + make_interval(mins => minutes))
    returning id into made;
  insert into hp.session_contacts (session_id, contact_id)
    select made, c.contact_id from hp.safety_contacts c
      where c.owner_id = me and c.id = any(contacts) and c.state = 'accepted' and hp.is_assured_adult(c.contact_id);
  get diagnostics chosen = row_count;
  if chosen = 0 or chosen <> cardinality(contacts) then perform hp.deny('VALIDATION_ERROR'); end if;
  perform hp.audit('safety.started', 'safety_session:' || made);
  return made;
exception when unique_violation then perform hp.deny('CONFLICT');
end $$;

create function hp.live_session(which uuid) returns hp.safety_sessions
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions;
begin
  select * into s from hp.safety_sessions where id = which for update;
  if s.id is null or s.owner_id <> hp.actor() then perform hp.deny('FORBIDDEN'); end if;
  if s.state not in ('active','awaiting_response','contacts_alerted') or s.ends_at <= now() then perform hp.deny('CONFLICT'); end if;
  return s;
end $$;

-- "I'm all right." The next check-in moves on, but never past the end she chose.
create function hp.check_in(which uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions := hp.live_session(which); next_due timestamptz;
begin
  next_due := least(now() + s.check_in_every, s.ends_at);
  update hp.safety_sessions set state = 'active', check_in_due = next_due, alerted_at = null where id = which;
  update hp.notifications n set state = 'cancelled' from hp.session_contacts c
    where c.session_id = which and n.id = c.notification_id and n.state = 'queued';
  update hp.session_contacts set notification_id = null, seen_at = null, acknowledged_at = null where session_id = which;
  return next_due;
end $$;

create function hp.end_safety_session(which uuid, safely boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions := hp.live_session(which);
begin
  update hp.safety_sessions set state = case when safely then 'completed' else 'cancelled' end, closed_at = now() where id = s.id;
  perform hp.audit('safety.ended', 'safety_session:' || which, case when safely then 'completed' else 'cancelled' end);
end $$;

-- She can also ask for the message to go now, without waiting for a missed check-in.
create function hp.alert_contacts(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c record; note uuid;
begin
  for c in select x.contact_id from hp.session_contacts x where x.session_id = which and x.notification_id is null loop
    insert into hp.notifications (principal_id, kind, idempotency_key, drop_after)
      values (c.contact_id, 'check_in', 'check_in:' || which || ':' || c.contact_id || ':' || gen_random_uuid(), now() + interval '1 hour')
      returning id into note;
    update hp.session_contacts set notification_id = note where session_id = which and contact_id = c.contact_id;
  end loop;
  update hp.safety_sessions set state = 'contacts_alerted', alerted_at = coalesce(alerted_at, now()) where id = which;
end $$;
create function hp.alert_now(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions := hp.live_session(which);
begin
  perform hp.alert_contacts(s.id);
  perform hp.audit('safety.alerted', 'safety_session:' || which);
end $$;

create function hp.contact_devices(which uuid) returns table (device_id uuid, public_key text)
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions := hp.live_session(which);
begin
  if not s.shares_position then perform hp.deny('FORBIDDEN'); end if;
  return query select d.device_id, d.public_key from hp.session_contacts c
    join hp.devices d on d.principal_id = c.contact_id and d.enrollment_state = 'active' where c.session_id = which;
end $$;

create function hp.leave_session_notes(which uuid, notes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions := hp.live_session(which); n record;
begin
  if not s.shares_position then perform hp.deny('FORBIDDEN'); end if;
  for n in select key::uuid as device, value as sealed from jsonb_each_text(notes) loop
    if not exists (select 1 from hp.session_contacts c join hp.devices d on d.principal_id = c.contact_id and d.enrollment_state = 'active'
        where c.session_id = which and d.device_id = n.device) then perform hp.deny('FORBIDDEN'); end if;
    insert into hp.session_notes (session_id, device_id, sealed) values (which, n.device, n.sealed)
      on conflict (session_id, device_id) do update set sealed = excluded.sealed, received_at = now();
  end loop;
exception
  when check_violation or invalid_text_representation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- How far a message really got. "Accepted" is the push service's word, not a person's.
create function hp.reach(session uuid, contact uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when c.acknowledged_at is not null then 'acknowledged'
    when c.seen_at is not null then 'opened'
    when n.id is null then 'not_sent'
    when n.state = 'transport_accepted' then 'accepted_by_push_service'
    when n.state = 'queued' then 'waiting'
    else 'failed' end
  from hp.session_contacts c left join hp.notifications n on n.id = c.notification_id
  where c.session_id = session and c.contact_id = contact
$$;

create function hp.my_safety_session() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'state', s.state, 'check_in_due', s.check_in_due, 'ends_at', s.ends_at, 'shares_position', s.shares_position,
    'alerted_at', s.alerted_at, 'watched', hp.is_watching(), 'contacts', (select jsonb_agg(jsonb_build_object('contact', k.id, 'message', hp.reach(s.id, c.contact_id)) order by k.created_at)
      from hp.session_contacts c join hp.safety_contacts k on k.contact_id = c.contact_id and k.owner_id = s.owner_id and k.state = 'accepted' where c.session_id = s.id))
  from hp.safety_sessions s where s.owner_id = hp.principal_id() and hp.is_active_principal()
    and s.state in ('active','awaiting_response','contacts_alerted') and s.ends_at > now()
$$;

-- What a contact sees: that someone missed a check-in, and the newest locked note for this
-- phone. Nothing before a message was due, and nothing once the session is over.
create function hp.sessions_shared_with_me()
returns table (id uuid, contact uuid, state text, alerted_at timestamptz, ends_at timestamptz, acknowledged boolean, sealed text, received_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  update hp.session_contacts c set seen_at = now() from hp.safety_sessions s
    where s.id = c.session_id and c.contact_id = me and c.seen_at is null and s.state = 'contacts_alerted' and s.ends_at > now();
  return query select s.id, k.id, s.state, s.alerted_at, s.ends_at, c.acknowledged_at is not null, n.sealed, n.received_at
    from hp.session_contacts c join hp.safety_sessions s on s.id = c.session_id
    join hp.safety_contacts k on k.owner_id = s.owner_id and k.contact_id = me and k.state = 'accepted'
    left join hp.session_notes n on n.session_id = s.id and n.device_id = hp.device_id()
    where c.contact_id = me and s.state = 'contacts_alerted' and s.ends_at > now() and hp.is_assured_adult(me);
end $$;

create function hp.acknowledge_session(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  update hp.session_contacts c set acknowledged_at = coalesce(c.acknowledged_at, now()), seen_at = coalesce(c.seen_at, now()) from hp.safety_sessions s
    where c.session_id = which and c.contact_id = me and s.id = which and s.state = 'contacts_alerted' and s.ends_at > now();
  if not found then perform hp.deny('FORBIDDEN'); end if;
end $$;

-- ------------------------------------------------------------- schedule ----
create function hp.run_safety_work() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record; alerted int := 0; ended int; erased int;
begin
  update hp.safety_watch set looked_at = now();
  update hp.safety_sessions set state = 'awaiting_response' where state = 'active' and check_in_due <= now() and ends_at > now();
  -- Five minutes to answer before anyone else hears of it.
  for s in select id from hp.safety_sessions where state = 'awaiting_response'
      and check_in_due <= now() - interval '5 minutes' and ends_at > now() for update skip locked loop
    perform hp.alert_contacts(s.id);
    alerted := alerted + 1;
  end loop;
  -- Running out is not the same as being safe, so it has its own word.
  update hp.safety_sessions set state = 'expired', closed_at = now()
    where state in ('active','awaiting_response','contacts_alerted') and ends_at <= now();
  get diagnostics ended = row_count;
  delete from hp.session_notes n using hp.safety_sessions x where x.id = n.session_id and x.closed_at is not null;
  delete from hp.safety_sessions where closed_at < now() - interval '7 days';
  get diagnostics erased = row_count;
  return jsonb_build_object('alerted', alerted, 'expired', ended, 'erased', erased);
end $$;

create function hp.on_session_closed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.closed_at is not null and old.closed_at is null then
    delete from hp.session_notes where session_id = new.id;
    update hp.notifications n set state = 'cancelled' from hp.session_contacts c
      where c.session_id = new.id and n.id = c.notification_id and n.state = 'queued';
  end if;
  return null;
end $$;
create trigger session_closed after update of closed_at on hp.safety_sessions
  for each row execute function hp.on_session_closed();

create function hp.end_safety_for(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update hp.safety_sessions set state = 'cancelled', closed_at = now() where owner_id = who and closed_at is null;
  delete from hp.session_contacts where contact_id = who;
  update hp.safety_contacts set state = 'ended' where who in (owner_id, contact_id) and state <> 'ended';
end $$;
create function hp.on_safety_lost() returns trigger language plpgsql security definer set search_path = '' as $$
declare who uuid;
begin
  if tg_table_name = 'consents' then
    if new.purpose = 'adult_safety_session' and new.state = 'withdrawn' then
      update hp.safety_sessions s set state = 'cancelled', closed_at = now() from hp.policy_subjects p
        where p.id = new.subject_id and s.owner_id = p.principal_id and s.closed_at is null; end if;
  elsif tg_table_name = 'policy_subjects' then
    if old.assurance_status = 'adult' and new.assurance_status <> 'adult' then who := old.principal_id; end if;
  elsif new.account_status = 'deleted' and old.account_status <> 'deleted' then who := new.id;
  end if;
  if who is not null then perform hp.end_safety_for(who); end if;
  return null;
end $$;
create trigger safety_lost after update of state on hp.consents for each row execute function hp.on_safety_lost();
create trigger safety_lost after update of assurance_status on hp.policy_subjects for each row execute function hp.on_safety_lost();
create trigger safety_lost after update of account_status on hp.principals for each row execute function hp.on_safety_lost();

-- Blocking someone in a circle also ends being each other's safety contact.
create function hp.on_block() returns trigger language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  for c in select id from hp.safety_contacts where state <> 'ended'
      and ((owner_id = new.blocker_id and contact_id = new.blocked_id) or (owner_id = new.blocked_id and contact_id = new.blocker_id)) loop
    perform hp.answer_safety_contact(c.id, false);
  end loop;
  return null;
end $$;
create trigger blocked after insert on hp.blocks for each row execute function hp.on_block();

-- ------------------------------------------------- row-level security ----
alter table hp.safety_contacts enable row level security;
alter table hp.safety_sessions enable row level security;
alter table hp.session_contacts enable row level security;
alter table hp.session_notes enable row level security;
grant select (id, owner_id, contact_id, state, created_at) on hp.safety_contacts to hp_user;
create policy involved_contact on hp.safety_contacts for select to hp_user
  using (hp.is_active_principal() and hp.principal_id() in (owner_id, contact_id));

revoke execute on all functions in schema hp from public;
grant execute on function hp.invite_safety_contact(uuid), hp.answer_safety_contact(uuid, boolean),
  hp.start_safety_session(uuid[], int, int, boolean), hp.check_in(uuid), hp.end_safety_session(uuid, boolean), hp.alert_now(uuid),
  hp.contact_devices(uuid), hp.leave_session_notes(uuid, jsonb), hp.my_safety_session(), hp.sessions_shared_with_me(),
  hp.acknowledge_session(uuid) to hp_user;
grant execute on function hp.run_safety_work() to hp_worker;
