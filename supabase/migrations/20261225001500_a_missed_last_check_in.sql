-- The last check-in falls on the end she chose. Until now everything stopped at that moment, so
-- somebody who had gone silent by then was never missed, and people told shortly before the
-- end stopped seeing it. Now the end she chose is when the last answer is due. Without an answer her
-- people are told, and they go on seeing it for up to twelve hours, or until she answers.
-- No new position is taken after the end she chose.
create function hp.session_over(s hp.safety_sessions) returns boolean language sql stable set search_path = '' as $$
  select s.closed_at is not null or coalesce(s.alerted_at, s.check_in_due) + interval '12 hours' <= now()
$$;

create or replace function hp.live_session(which uuid) returns hp.safety_sessions
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions;
begin
  select * into s from hp.safety_sessions where id = which for update;
  if s.id is null or s.owner_id <> hp.actor() then perform hp.deny('FORBIDDEN'); end if;
  if hp.session_over(s) then perform hp.deny('CONFLICT'); end if;
  return s;
end $$;

-- "I'm all right." From five minutes before the end she chose this is the last answer, and it
-- closes the check-in. Otherwise the next one moves on, but never past that end.
create or replace function hp.check_in(which uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions := hp.live_session(which); next_due timestamptz;
begin
  if now() >= s.ends_at - interval '5 minutes' then
    update hp.safety_sessions set state = 'completed', closed_at = now() where id = which;
    perform hp.audit('safety.ended', 'safety_session:' || which, 'completed');
    return null;
  end if;
  next_due := least(now() + s.check_in_every, s.ends_at);
  update hp.safety_sessions set state = 'active', check_in_due = next_due, alerted_at = null where id = which;
  update hp.notifications n set state = 'cancelled' from hp.session_contacts c
    where c.session_id = which and n.id = c.notification_id and n.state = 'queued';
  update hp.session_contacts set notification_id = null, seen_at = null, acknowledged_at = null where session_id = which;
  return next_due;
end $$;

create or replace function hp.contact_devices(which uuid) returns table (device_id uuid, public_key text)
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions := hp.live_session(which);
begin
  if not s.shares_position then perform hp.deny('FORBIDDEN'); end if;
  if s.ends_at <= now() then perform hp.deny('CONFLICT'); end if;
  return query select d.device_id, d.public_key from hp.session_contacts c
    join hp.devices d on d.principal_id = c.contact_id and d.enrollment_state = 'active' where c.session_id = which;
end $$;

create or replace function hp.leave_session_notes(which uuid, notes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s hp.safety_sessions := hp.live_session(which); n record;
begin
  if not s.shares_position then perform hp.deny('FORBIDDEN'); end if;
  if s.ends_at <= now() then perform hp.deny('CONFLICT'); end if;
  for n in select key::uuid as device, value as sealed from jsonb_each_text(notes) loop
    if not exists (select 1 from hp.session_contacts c join hp.devices d on d.principal_id = c.contact_id and d.enrollment_state = 'active'
        where c.session_id = which and d.device_id = n.device) then perform hp.deny('FORBIDDEN'); end if;
    insert into hp.session_notes (session_id, device_id, sealed) values (which, n.device, n.sealed)
      on conflict (session_id, device_id) do update set sealed = excluded.sealed, received_at = now();
  end loop;
exception
  when check_violation or invalid_text_representation then perform hp.deny('VALIDATION_ERROR');
end $$;

create or replace function hp.my_safety_session() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'state', s.state, 'check_in_due', s.check_in_due, 'ends_at', s.ends_at, 'shares_position', s.shares_position,
    'alerted_at', s.alerted_at, 'watched', hp.is_watching(), 'contacts', (select jsonb_agg(jsonb_build_object('contact', k.id, 'message', hp.reach(s.id, c.contact_id)) order by k.created_at)
      from hp.session_contacts c join hp.safety_contacts k on k.contact_id = c.contact_id and k.owner_id = s.owner_id and k.state = 'accepted' where c.session_id = s.id))
  from hp.safety_sessions s where s.owner_id = hp.principal_id() and hp.is_active_principal()
    and not hp.session_over(s)
$$;

create or replace function hp.sessions_shared_with_me()
returns table (id uuid, contact uuid, state text, alerted_at timestamptz, ends_at timestamptz, acknowledged boolean, sealed text, received_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  update hp.session_contacts c set seen_at = now() from hp.safety_sessions s
    where s.id = c.session_id and c.contact_id = me and c.seen_at is null and s.state = 'contacts_alerted' and not hp.session_over(s);
  return query select s.id, k.id, s.state, s.alerted_at, s.ends_at, c.acknowledged_at is not null, n.sealed, n.received_at
    from hp.session_contacts c join hp.safety_sessions s on s.id = c.session_id
    join hp.safety_contacts k on k.owner_id = s.owner_id and k.contact_id = me and k.state = 'accepted'
    left join hp.session_notes n on n.session_id = s.id and n.device_id = hp.device_id()
    where c.contact_id = me and s.state = 'contacts_alerted' and not hp.session_over(s) and hp.is_assured_adult(me);
end $$;

create or replace function hp.acknowledge_session(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  update hp.session_contacts c set acknowledged_at = coalesce(c.acknowledged_at, now()), seen_at = coalesce(c.seen_at, now()) from hp.safety_sessions s
    where c.session_id = which and c.contact_id = me and s.id = which and s.state = 'contacts_alerted' and not hp.session_over(s);
  if not found then perform hp.deny('FORBIDDEN'); end if;
end $$;

create or replace function hp.run_safety_work() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s record; alerted int := 0; ended int; erased int;
begin
  update hp.safety_watch set looked_at = now();
  update hp.safety_sessions x set state = 'awaiting_response' where x.state = 'active' and x.check_in_due <= now() and not hp.session_over(x);
  -- Five minutes to answer before anyone else hears of it.
  for s in select x.id from hp.safety_sessions x where x.state = 'awaiting_response'
      and x.check_in_due <= now() - interval '5 minutes' and not hp.session_over(x) for update skip locked loop
    perform hp.alert_contacts(s.id);
    alerted := alerted + 1;
  end loop;
  -- Running out is not the same as being safe, so it has its own word.
  update hp.safety_sessions x set state = 'expired', closed_at = now()
    where x.state in ('active','awaiting_response','contacts_alerted') and hp.session_over(x);
  get diagnostics ended = row_count;
  delete from hp.session_notes n using hp.safety_sessions x where x.id = n.session_id and x.closed_at is not null;
  delete from hp.safety_sessions where closed_at < now() - interval '7 days';
  get diagnostics erased = row_count;
  return jsonb_build_object('alerted', alerted, 'expired', ended, 'erased', erased);
end $$;

-- The person on duty also counts the ones past their end that nobody has answered.
create or replace function hp.operations_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare month_start timestamptz := date_trunc('month', now());
begin
  if not hp.is_staff('operations') then perform hp.deny('FORBIDDEN'); end if;
  perform hp.audit('operations.viewed', 'operations');
  return jsonb_build_object(
    'queue', hp.queue_health(),
    'safety_checked_at', (select looked_at from hp.safety_watch),
    'safety_running', (select count(*) from hp.safety_sessions where state in ('active','awaiting_response','contacts_alerted')),
    'notifications', jsonb_build_object(
      'waiting', (select count(*) from hp.notifications where state = 'queued'),
      'failed_today', (select count(*) from hp.notifications where state = 'failed' and created_at > now() - interval '1 day')),
    'deletions', jsonb_build_object(
      'open', (select count(*) from hp.deletion_jobs where status in ('accepted','processing')),
      'held', (select count(*) from hp.deletion_jobs where status = 'held'),
      'failed', (select count(*) from hp.deletion_jobs where status = 'failed'),
      'oldest_open_since', (select min(requested_at) from hp.deletion_jobs where status in ('accepted','processing')),
      'files_waiting', (select count(*) from hp.storage_erasures)),
    'backups', jsonb_build_object(
      'finished_today', (select count(*) from hp.snapshots where state = 'finalized' and created_at > now() - interval '1 day'),
      'failed_today', (select count(*) from hp.snapshots where state = 'failed' and created_at > now() - interval '1 day')),
    'listings', jsonb_build_object(
      'published', (select count(*) from hp.opportunities where status = 'published'),
      'recheck_due', (select count(*) from hp.opportunities where status = 'published' and next_review_at <= now()),
      'reports_this_week', (select count(*) from hp.listing_reports where created_at > now() - interval '7 days')),
    'moderation', jsonb_build_object(
      'staffed', hp.community_staffed(),
      'cover_ends_at', (select max(c.ends_at) from hp.moderation_cover c where c.starts_at <= now() and c.ends_at > now()),
      'waiting', (select count(*) from hp.moderation_cases where state in ('submitted','appealed')),
      'urgent', (select count(*) from hp.moderation_cases where state in ('submitted','investigating') and urgent),
      'oldest_waiting_since', (select min(opened_at) from hp.moderation_cases where state = 'submitted')),
    'assistance', jsonb_build_object(
      'budget_micros', (select monthly_micros from hp.assistance_budget),
      'spent_micros', (select coalesce(sum(coalesce(cost_micros, reserved_micros)), 0) from hp.assistance_requests where created_at >= month_start),
      'answered', (select count(*) from hp.assistance_requests where created_at >= month_start and state = 'answered'),
      'not_shown', (select count(*) from hp.assistance_requests where created_at >= month_start and state = 'refused'),
      'failed', (select count(*) from hp.assistance_requests where created_at >= month_start and state = 'failed')),
    'staff', coalesce((select jsonb_agg(to_jsonb(x) order by x.role) from (
      select role, count(*)::int as people, min(expires_at) as next_expiry from hp.staff_roles
      where revoked_at is null and expires_at > now() group by role) x), '[]'));
end $$;

revoke execute on all functions in schema hp from public;
