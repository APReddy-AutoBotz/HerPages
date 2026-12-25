-- Adult circles, bounded mentoring, reports, moderation and appeals (HP-018, HP-019).
--
-- This is connected content: the service and an assigned moderator can read it, unlike
-- private Pages. Nobody sees anybody's account id. People are known by a name they choose
-- for one circle. There is no search for people and no message outside a shared circle.

-- ------------------------------------------------------- operating cover ----
-- Posting is possible only while named people have agreed to watch. It stops by itself.
create table hp.moderation_cover (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '31 days')
);

create function hp.set_moderation_cover(from_when timestamptz, until timestamptz) returns uuid
language sql security definer set search_path = '' as $$
  insert into hp.moderation_cover (starts_at, ends_at) values (from_when, until) returning id
$$;
create function hp.end_moderation_cover() returns void
language sql security definer set search_path = '' as $$
  update hp.moderation_cover set ends_at = now() where starts_at < now() and ends_at > now()
$$;

-- Two people at least, so that an appeal can go to someone else.
create function hp.community_staffed() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from hp.moderation_cover c where c.starts_at <= now() and c.ends_at > now())
    and 2 <= (select count(distinct s.principal_id) from hp.staff_roles s
      join hp.principals p on p.id = s.principal_id and p.account_status = 'active'
      where s.role = 'moderator' and s.revoked_at is null and s.expires_at > now())
$$;

-- --------------------------------------------------------------- tables ----
create table hp.groups (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'circle' check (kind in ('circle','mentoring')),
  name text not null check (length(btrim(name)) between 2 and 80),
  about text not null check (length(about) between 2 and 500),
  rules text not null check (length(rules) between 10 and 4000),
  state text not null default 'draft' check (state in ('draft','open','paused','closed')),
  created_at timestamptz not null default now()
);

create table hp.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references hp.groups(id),
  principal_id uuid not null references hp.principals(id),
  alias text not null check (length(btrim(alias)) between 2 and 40),
  state text not null default 'active' check (state in ('active','left','removed')),
  joined_at timestamptz not null default now(),
  unique (group_id, principal_id)
);
create unique index on hp.group_members (group_id, lower(btrim(alias))) where state = 'active';
create index on hp.group_members (principal_id);

create table hp.posts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references hp.groups(id),
  member_id uuid not null references hp.group_members(id),
  reply_to uuid references hp.posts(id),
  -- Null once the author took it back or it was erased.
  body text check (length(body) between 1 and 2000),
  state text not null default 'visible' check (state in ('visible','held','removed','withdrawn')),
  created_at timestamptz not null default now()
);
create index on hp.posts (group_id, created_at desc);

create table hp.blocks (
  blocker_id uuid not null references hp.principals(id),
  blocked_id uuid not null references hp.principals(id),
  -- Which name was blocked, so the person can recognise and undo it.
  member_id uuid not null references hp.group_members(id),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table hp.moderation_cases (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references hp.posts(id),
  about_id uuid not null references hp.principals(id),
  category text not null check (category in ('harassment','threat','sexual','minor_at_risk','self_harm',
    'personal_information','impersonation','scam','contact_details','other')),
  urgent boolean not null default false,
  -- The text as it was when reported. The author taking the post back does not remove it.
  evidence text,
  state text not null default 'submitted'
    check (state in ('submitted','investigating','actioned','appealed','appeal_investigating','closed')),
  assigned_to uuid references hp.principals(id),
  action text check (action in ('no_action','remove_post','remove_from_circle','suspend')),
  reason text check (length(reason) between 3 and 1000),
  decided_by uuid references hp.principals(id),
  decided_at timestamptz,
  suspended_until timestamptz,
  appeal_until timestamptz,
  appeal text check (length(appeal) between 3 and 2000),
  appeal_outcome text check (appeal_outcome in ('upheld','overturned')),
  appeal_reason text check (length(appeal_reason) between 3 and 1000),
  escalated_at timestamptz,
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index one_open_case on hp.moderation_cases (post_id) where state in ('submitted','investigating');
create index on hp.moderation_cases (about_id);

-- Who reported. Only the reporter can ever see this row, not even the moderator.
create table hp.case_reports (
  case_id uuid not null references hp.moderation_cases(id),
  reporter_id uuid not null references hp.principals(id),
  category text not null,
  created_at timestamptz not null default now(),
  primary key (case_id, reporter_id)
);

create table hp.community_suspensions (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references hp.principals(id),
  case_id uuid not null references hp.moderation_cases(id),
  until timestamptz not null,
  lifted_at timestamptz
);
create index on hp.community_suspensions (principal_id);

-- --------------------------------------------------------------- checks ----
create function hp.may_connect(who uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select hp.is_assured_adult(who)
    and exists (select 1 from hp.policy_subjects s where s.principal_id = who and hp.has_consent(s.id, 'adult_community'))
    and not exists (select 1 from hp.community_suspensions x
      where x.principal_id = who and x.lifted_at is null and x.until > now())
$$;

create function hp.connected() returns boolean
language sql stable security definer set search_path = '' as $$ select hp.may_connect(hp.principal_id()) $$;

create function hp.require_connection(me uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not hp.is_assured_adult(me) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if not hp.has_consent(hp.own_subject(), 'adult_community') then perform hp.deny('CONSENT_REQUIRED'); end if;
  if not hp.may_connect(me) then perform hp.deny('FORBIDDEN'); end if;
end $$;

create function hp.blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from hp.blocks x
    where (x.blocker_id = a and x.blocked_id = b) or (x.blocker_id = b and x.blocked_id = a))
$$;

-- Links, addresses, numbers and other apps, including digits written as words or in Telugu
-- and Hindi. It finds the ordinary attempts, not every one; a person looks at what it holds.
create function hp.has_contact_details(body text) returns boolean
language sql immutable set search_path = '' as $$
  with t as (select lower(translate(body, '౦౧౨౩౪౫౬౭౮౯०१२३४५६७८९', '01234567890123456789')) as txt)
  select txt ~ '(https?:|www\.|[a-z0-9-]+\s?(\.|\(dot\)|\sdot\s)\s?(com|in|org|net|me|io|co|app|link|ly)\y)'
    or txt ~ '@|\(at\)'
    or regexp_replace(txt, '[^0-9a-z]', '', 'g') ~ '[0-9]{8}'
    or txt ~ '((zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple)[\s,.-]*){6}'
    or txt ~ '\y(whats\s?app|telegram|insta(gram)?|snap\s?chat|discord|facebook|messenger)\y'
  from t
$$;

-- -------------------------------------------------------------- circles ----
create function hp.save_circle(circle uuid, content jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare made uuid;
begin
  perform hp.actor();
  if not hp.is_staff('moderator') then perform hp.deny('FORBIDDEN'); end if;
  if circle is null then
    insert into hp.groups (name, about, rules)
      values (btrim(content->>'name'), content->>'about', content->>'rules') returning id into made;
  else
    update hp.groups set name = btrim(content->>'name'), about = content->>'about', rules = content->>'rules'
      where id = circle and kind = 'circle' and state <> 'closed' returning id into made;
    if made is null then perform hp.deny('CONFLICT'); end if;
  end if;
  perform hp.audit('circle.saved', 'circle:' || made);
  return made;
exception when check_violation or not_null_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.set_circle_state(circle uuid, wanted text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform hp.actor();
  if not hp.is_staff('moderator') then perform hp.deny('FORBIDDEN'); end if;
  if wanted not in ('open','paused','closed') then perform hp.deny('VALIDATION_ERROR'); end if;
  if wanted = 'open' and not hp.community_staffed() then perform hp.deny('CONFLICT'); end if;
  update hp.groups set state = wanted where id = circle and kind = 'circle' and state <> 'closed';
  if not found then perform hp.deny('CONFLICT'); end if;
  perform hp.audit('circle.state_changed', 'circle:' || circle, wanted);
end $$;

create function hp.join_circle(circle uuid, chosen_alias text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); m hp.group_members;
begin
  perform hp.require_connection(me);
  if not exists (select 1 from hp.groups g where g.id = circle and g.kind = 'circle' and g.state = 'open')
    then perform hp.deny('FORBIDDEN'); end if;
  if hp.has_contact_details(chosen_alias) then perform hp.deny('VALIDATION_ERROR'); end if;
  select * into m from hp.group_members where group_id = circle and principal_id = me for update;
  if m.state = 'removed' then perform hp.deny('FORBIDDEN'); end if;
  if m.id is null then
    insert into hp.group_members (group_id, principal_id, alias) values (circle, me, btrim(chosen_alias)) returning * into m;
  else
    update hp.group_members set state = 'active', alias = btrim(chosen_alias) where id = m.id;
  end if;
  perform hp.audit('circle.joined', 'member:' || m.id);
  return m.id;
exception
  when unique_violation then perform hp.deny('CONFLICT');
  when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.leave_circle(circle uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  update hp.group_members set state = 'left' where group_id = circle and principal_id = me and state = 'active';
end $$;

create function hp.open_case_for(which hp.posts, why text, is_urgent boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare made uuid;
begin
  select id into made from hp.moderation_cases
    where post_id = which.id and state in ('submitted','investigating') for update;
  if made is not null then
    if is_urgent then update hp.moderation_cases set urgent = true where id = made; end if;
    return made;
  end if;
  insert into hp.moderation_cases (post_id, about_id, category, urgent, evidence)
    select which.id, m.principal_id, why, is_urgent, which.body from hp.group_members m where m.id = which.member_id
    returning id into made;
  perform hp.emit('moderation.case_opened', 'case:' || made, 'moderation.case_opened:' || made);
  return made;
end $$;

create function hp.write_post(circle uuid, words text, answers uuid default null)
returns table (id uuid, state text) language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); m hp.group_members; parent hp.posts; made hp.posts;
begin
  perform hp.require_connection(me);
  select * into m from hp.group_members g where g.group_id = circle and g.principal_id = me and g.state = 'active';
  if m.id is null or not exists (select 1 from hp.groups g where g.id = circle and g.state = 'open')
    then perform hp.deny('FORBIDDEN'); end if;
  if not hp.community_staffed() then perform hp.deny('CONFLICT'); end if;
  if answers is not null then
    select p.* into parent from hp.posts p join hp.group_members a on a.id = p.member_id
      where p.id = answers and p.group_id = circle and p.state = 'visible' and not hp.blocked_between(me, a.principal_id);
    if parent.id is null then perform hp.deny('FORBIDDEN'); end if;
  end if;
  if (select count(*) from hp.posts p where p.member_id = m.id and p.created_at > now() - interval '1 hour') >= 20
    then perform hp.deny('RATE_LIMITED'); end if;
  insert into hp.posts (group_id, member_id, reply_to, body, state)
    -- Answers stay one level deep.
    values (circle, m.id, coalesce(parent.reply_to, parent.id), btrim(words),
      case when hp.has_contact_details(words) then 'held' else 'visible' end) returning * into made;
  if made.state = 'held' then perform hp.open_case_for(made, 'contact_details', false); end if;
  return query select made.id, made.state;
exception when check_violation or not_null_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.withdraw_post(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  update hp.posts p set state = 'withdrawn', body = null from hp.group_members m
    where p.id = which and m.id = p.member_id and m.principal_id = me and p.state in ('visible','held');
  if not found then perform hp.deny('FORBIDDEN'); end if;
end $$;

-- What a member may read. Two people who blocked each other do not see each other at all.
create function hp.read_posts(circle uuid, before timestamptz default null, how_many int default 50)
returns table (id uuid, member_id uuid, alias text, mine boolean, reply_to uuid, body text, state text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  if not hp.is_assured_adult(me) or not exists (select 1 from hp.group_members g join hp.groups c on c.id = g.group_id
      where g.group_id = circle and g.principal_id = me and g.state = 'active' and c.state in ('open','paused'))
    or not hp.may_connect(me) then perform hp.deny('FORBIDDEN'); end if;
  return query select p.id, p.member_id, m.alias, m.principal_id = me, p.reply_to, p.body, p.state, p.created_at
    from hp.posts p join hp.group_members m on m.id = p.member_id
    where p.group_id = circle and (before is null or p.created_at < before)
      and (p.state = 'visible' or (p.state = 'held' and m.principal_id = me))
      and not hp.blocked_between(me, m.principal_id)
    order by p.created_at desc, p.id limit least(how_many, 100);
end $$;

-- ------------------------------------------------------ report and block ----
create function hp.shared_member(who uuid) returns hp.group_members
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := hp.actor(); m hp.group_members;
begin
  select o.* into m from hp.group_members o
    where o.id = who and o.principal_id <> me and exists (
      select 1 from hp.group_members mine where mine.group_id = o.group_id and mine.principal_id = me);
  if m.id is null then perform hp.deny('FORBIDDEN'); end if;
  return m;
end $$;

create function hp.block_member(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); m hp.group_members := hp.shared_member(who);
begin
  insert into hp.blocks (blocker_id, blocked_id, member_id) values (me, m.principal_id, m.id) on conflict do nothing;
  -- Mentoring is a circle of two, so blocking ends it.
  update hp.groups g set state = 'closed' where g.kind = 'mentoring' and g.state <> 'closed'
    and exists (select 1 from hp.group_members a where a.group_id = g.id and a.principal_id = me)
    and exists (select 1 from hp.group_members b where b.group_id = g.id and b.principal_id = m.principal_id);
end $$;

create function hp.unblock_member(who uuid) returns void
language sql security definer set search_path = '' as $$
  delete from hp.blocks where blocker_id = hp.actor() and member_id = who
$$;

create function hp.my_blocks() returns table (member_id uuid, alias text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.member_id, m.alias, b.created_at from hp.blocks b join hp.group_members m on m.id = b.member_id
  where b.blocker_id = hp.principal_id() and hp.is_active_principal() order by b.created_at desc
$$;

-- Reporting needs no posting rights and never tells the other person who it was.
create function hp.report_post(which uuid, why text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); p hp.posts; made uuid;
  is_urgent boolean := why in ('threat','sexual','minor_at_risk','self_harm');
begin
  if why not in ('harassment','threat','sexual','minor_at_risk','self_harm','personal_information','impersonation','scam','other')
    then perform hp.deny('VALIDATION_ERROR'); end if;
  select x.* into p from hp.posts x where x.id = which and x.state in ('visible','held','removed') for update;
  if p.id is null then perform hp.deny('FORBIDDEN'); end if;
  perform hp.shared_member(p.member_id);
  if (select count(*) from hp.case_reports r where r.reporter_id = me and r.created_at > now() - interval '1 day') >= 20
    then perform hp.deny('RATE_LIMITED'); end if;
  made := hp.open_case_for(p, why, is_urgent);
  insert into hp.case_reports (case_id, reporter_id, category) values (made, me, why) on conflict do nothing;
  -- Out of sight until a person has looked, for the few kinds where waiting does harm.
  if is_urgent then update hp.posts set state = 'held' where id = p.id and state = 'visible'; end if;
end $$;

create function hp.my_reports() returns table (category text, created_at timestamptz, looked_at boolean)
language sql stable security definer set search_path = '' as $$
  select r.category, r.created_at, c.decided_at is not null from hp.case_reports r
  join hp.moderation_cases c on c.id = r.case_id
  where r.reporter_id = hp.principal_id() and hp.is_active_principal() order by r.created_at desc limit 100
$$;

-- ----------------------------------------------------------- moderation ----
-- Someone who is involved can neither see nor handle a case.
create function hp.may_moderate(c hp.moderation_cases) returns boolean
language sql stable security definer set search_path = '' as $$
  select hp.is_staff('moderator') and c.about_id <> hp.principal_id()
    and not exists (select 1 from hp.case_reports r where r.case_id = c.id and r.reporter_id = hp.principal_id())
$$;

create function hp.moderation_queue()
returns table (id uuid, category text, urgent boolean, state text, opened_at timestamptz, reports int, yours boolean, escalated boolean)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  if not hp.is_staff('moderator') then perform hp.deny('FORBIDDEN'); end if;
  return query select c.id, c.category, c.urgent, c.state, c.opened_at,
      (select count(*)::int from hp.case_reports r where r.case_id = c.id), c.assigned_to is not distinct from me, c.escalated_at is not null
    from hp.moderation_cases c
    where hp.may_moderate(c) and (c.assigned_to = me or (c.assigned_to is null
      and (c.state = 'submitted' or (c.state = 'appealed' and c.decided_by <> me))))
    order by c.urgent desc, c.opened_at limit 200;
end $$;

create function hp.take_case(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); c hp.moderation_cases;
begin
  select * into c from hp.moderation_cases where id = which for update;
  if c.id is null or not hp.may_moderate(c) then perform hp.deny('FORBIDDEN'); end if;
  if c.assigned_to = me then return; end if;
  if c.assigned_to is not null or c.state not in ('submitted','appealed') then perform hp.deny('CONFLICT'); end if;
  if c.state = 'appealed' and c.decided_by = me then perform hp.deny('FORBIDDEN'); end if;
  update hp.moderation_cases set assigned_to = me,
    state = case when state = 'appealed' then 'appeal_investigating' else 'investigating' end where id = which;
  perform hp.audit('case.taken', 'case:' || which);
end $$;

create function hp.my_case(which uuid) returns hp.moderation_cases
language plpgsql security definer set search_path = '' as $$
declare c hp.moderation_cases;
begin
  perform hp.actor();
  select * into c from hp.moderation_cases where id = which for update;
  if c.id is null or not hp.may_moderate(c) or c.assigned_to is distinct from hp.principal_id()
    then perform hp.deny('FORBIDDEN'); end if;
  return c;
end $$;

-- The one text that was reported, for the one person handling it. Every look is recorded.
create function hp.read_case(which uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c hp.moderation_cases := hp.my_case(which); answer jsonb;
begin
  select jsonb_build_object('id', c.id, 'category', c.category, 'urgent', c.urgent, 'state', c.state, 'opened_at', c.opened_at,
    'evidence', c.evidence, 'circle', g.name, 'circle_kind', g.kind, 'rules', g.rules, 'alias', m.alias, 'post_state', p.state,
    'reports', (select coalesce(jsonb_object_agg(x.category, x.n), '{}') from (
      select r.category, count(*)::int as n from hp.case_reports r where r.case_id = c.id group by 1) x),
    'earlier_actions', (select count(*) from hp.moderation_cases e where e.about_id = c.about_id and e.id <> c.id
      and e.action <> 'no_action' and e.appeal_outcome is distinct from 'overturned'),
    'action', c.action, 'reason', c.reason, 'appeal', c.appeal, 'escalated', c.escalated_at is not null)
  into answer from hp.posts p join hp.group_members m on m.id = p.member_id join hp.groups g on g.id = p.group_id where p.id = c.post_id;
  perform hp.audit('case.read', 'case:' || which);
  return answer;
end $$;

create function hp.release_case(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c hp.moderation_cases := hp.my_case(which);
begin
  update hp.moderation_cases set assigned_to = null,
    state = case when c.state = 'appeal_investigating' then 'appealed' else 'submitted' end where id = which;
  perform hp.audit('case.released', 'case:' || which);
end $$;

create function hp.decide_case(which uuid, what text, why text, days int default null) returns void
language plpgsql security definer set search_path = '' as $$
declare c hp.moderation_cases := hp.my_case(which); m hp.group_members; until timestamptz;
begin
  if c.state <> 'investigating' then perform hp.deny('CONFLICT'); end if;
  if (what = 'suspend') is distinct from (days is not null) or days not between 1 and 365 then perform hp.deny('VALIDATION_ERROR'); end if;
  select x.* into m from hp.group_members x join hp.posts p on p.member_id = x.id where p.id = c.post_id;
  if what = 'no_action' then
    update hp.posts set state = 'visible' where id = c.post_id and state = 'held';
  else
    update hp.posts set state = 'removed' where id = c.post_id and state in ('visible','held');
  end if;
  if what in ('remove_from_circle','suspend') then
    update hp.group_members set state = 'removed' where id = m.id;
    -- Mentoring cannot go on with one person.
    update hp.groups set state = 'closed' where id = m.group_id and kind = 'mentoring';
  end if;
  if what = 'suspend' then
    until := now() + make_interval(days => days);
    insert into hp.community_suspensions (principal_id, case_id, until) values (c.about_id, which, until);
  end if;
  update hp.moderation_cases set state = 'actioned', action = what, reason = btrim(why), decided_by = hp.principal_id(), decided_at = now(),
    assigned_to = null, suspended_until = until, appeal_until = now() + interval '30 days' where id = which;
  if what <> 'no_action' then perform hp.notify(c.about_id, 'review', null, 'case:' || which); end if;
  perform hp.audit('case.decided', 'case:' || which, what);
exception when check_violation or not_null_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- Marks a case for the people who follow the approved escalation procedure and keeps its
-- evidence. The software contacts nobody: no police, no guardian, no family.
create function hp.escalate_case(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c hp.moderation_cases := hp.my_case(which);
begin
  if c.escalated_at is not null then return; end if;
  update hp.moderation_cases set escalated_at = now(), urgent = true where id = which;
  perform hp.place_hold('case:' || which, 'safeguarding_escalation');
  perform hp.audit('case.escalated', 'case:' || which);
end $$;

-- What was decided about your own words, why, and until when you can ask for another look.
create function hp.decisions_about_me()
returns table (id uuid, circle text, your_words text, action text, reason text, decided_at timestamptz, suspended_until timestamptz,
  appeal_until timestamptz, state text, appeal_outcome text, appeal_reason text)
language sql stable security definer set search_path = '' as $$
  select c.id, g.name, c.evidence, c.action, c.reason, c.decided_at, c.suspended_until, c.appeal_until,
    case when c.state in ('appealed','appeal_investigating') then 'appealed' else c.state end, c.appeal_outcome, c.appeal_reason
  from hp.moderation_cases c join hp.posts p on p.id = c.post_id join hp.groups g on g.id = p.group_id
  where c.about_id = hp.principal_id() and hp.is_active_principal() and c.action <> 'no_action'
  order by c.decided_at desc limit 100
$$;

create function hp.appeal_case(which uuid, words text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); c hp.moderation_cases;
begin
  select * into c from hp.moderation_cases where id = which for update;
  if c.id is null or c.about_id <> me or c.action is null or c.action = 'no_action' then perform hp.deny('FORBIDDEN'); end if;
  if c.state <> 'actioned' or c.appeal_until <= now() then perform hp.deny('CONFLICT'); end if;
  update hp.moderation_cases set state = 'appealed', appeal = btrim(words) where id = which;
  perform hp.audit('case.appealed', 'case:' || which);
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.decide_appeal(which uuid, overturn boolean, why text) returns void
language plpgsql security definer set search_path = '' as $$
declare c hp.moderation_cases := hp.my_case(which);
begin
  if c.state <> 'appeal_investigating' then perform hp.deny('CONFLICT'); end if;
  if c.decided_by = hp.principal_id() then perform hp.deny('FORBIDDEN'); end if;
  if overturn then
    update hp.posts set state = 'visible' where id = c.post_id and state = 'removed' and body is not null;
    update hp.group_members m set state = 'active' from hp.posts p
      where p.id = c.post_id and m.id = p.member_id and m.state = 'removed' and c.action in ('remove_from_circle','suspend');
    update hp.community_suspensions set lifted_at = now() where case_id = which and lifted_at is null;
  end if;
  update hp.moderation_cases set state = 'closed', closed_at = now(), assigned_to = null, appeal_reason = btrim(why),
    appeal_outcome = case when overturn then 'overturned' else 'upheld' end where id = which;
  perform hp.notify(c.about_id, 'review', null, 'appeal:' || which);
  perform hp.audit('case.appeal_decided', 'case:' || which, case when overturn then 'overturned' else 'upheld' end);
exception
  when check_violation or not_null_violation then perform hp.deny('VALIDATION_ERROR');
  -- Somebody else took the name in the meantime. The person picks a new one by joining again.
  when unique_violation then perform hp.deny('CONFLICT');
end $$;

-- ------------------------------------------------------------ mentoring ----
create table hp.mentor_programs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references hp.organizations(id),
  title text not null check (length(btrim(title)) between 2 and 120),
  scope text not null check (length(scope) between 10 and 1000),
  boundaries text not null check (length(boundaries) between 10 and 4000),
  weeks int not null check (weeks between 1 and 26),
  state text not null default 'draft' check (state in ('draft','open','closed')),
  created_at timestamptz not null default now()
);

create table hp.mentors (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references hp.mentor_programs(id),
  principal_id uuid not null references hp.principals(id),
  alias text not null check (length(btrim(alias)) between 2 and 40),
  offers text not null check (length(offers) between 2 and 500),
  places int not null check (places between 1 and 10),
  -- What was checked and when: [{"what":"references","on":"2026-12-01"}]. Never "safe".
  checks jsonb not null default '[]',
  state text not null default 'proposed' check (state in ('proposed','active','ended')),
  created_at timestamptz not null default now(),
  unique (program_id, principal_id)
);

create table hp.mentorships (
  id uuid primary key default gen_random_uuid(),
  mentor_id uuid not null references hp.mentors(id),
  mentee_id uuid not null references hp.principals(id),
  alias text not null check (length(btrim(alias)) between 2 and 40),
  state text not null default 'requested' check (state in ('requested','active','declined','ended')),
  group_id uuid references hp.groups(id),
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check ((state = 'active') <= (group_id is not null and ends_at is not null))
);
create unique index one_mentorship on hp.mentorships (mentor_id, mentee_id) where state in ('requested','active');

create function hp.save_mentor_program(org uuid, program uuid, content jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare made uuid;
begin
  perform hp.actor();
  if not hp.has_org_role(org, array['owner']) or not hp.is_verified_org(org) then perform hp.deny('FORBIDDEN'); end if;
  if program is null then
    insert into hp.mentor_programs (org_id, title, scope, boundaries, weeks)
      values (org, btrim(content->>'title'), content->>'scope', content->>'boundaries', (content->>'weeks')::int) returning id into made;
  else
    -- What people agreed to does not change under them.
    update hp.mentor_programs set title = btrim(content->>'title'), scope = content->>'scope', boundaries = content->>'boundaries',
      weeks = (content->>'weeks')::int where id = program and org_id = org and state = 'draft' returning id into made;
    if made is null then perform hp.deny('CONFLICT'); end if;
  end if;
  perform hp.audit('mentor_program.saved', 'mentor_program:' || made);
  return made;
exception when check_violation or not_null_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.set_mentor_program_state(program uuid, wanted text) returns void
language plpgsql security definer set search_path = '' as $$
declare p hp.mentor_programs;
begin
  perform hp.actor();
  select * into p from hp.mentor_programs where id = program for update;
  if p.id is null or not hp.has_org_role(p.org_id, array['owner']) then perform hp.deny('FORBIDDEN'); end if;
  if wanted not in ('open','closed') then perform hp.deny('VALIDATION_ERROR'); end if;
  if wanted = 'open' and (not hp.is_verified_org(p.org_id) or not hp.community_staffed() or p.state = 'closed')
    then perform hp.deny('CONFLICT'); end if;
  update hp.mentor_programs set state = wanted where id = program;
  if wanted = 'closed' then
    update hp.mentorships s set state = 'ended' from hp.mentors m
      where m.id = s.mentor_id and m.program_id = program and s.state in ('requested','active');
  end if;
  perform hp.audit('mentor_program.state_changed', 'mentor_program:' || program, wanted);
end $$;

create function hp.offer_mentoring(program uuid, chosen_alias text, offer text, how_many int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); made uuid;
begin
  perform hp.require_connection(me);
  if not exists (select 1 from hp.mentor_programs p where p.id = program and p.state = 'open' and hp.is_verified_org(p.org_id))
    then perform hp.deny('FORBIDDEN'); end if;
  if hp.has_contact_details(chosen_alias || ' ' || offer) then perform hp.deny('VALIDATION_ERROR'); end if;
  insert into hp.mentors (program_id, principal_id, alias, offers, places)
    values (program, me, btrim(chosen_alias), btrim(offer), how_many) returning id into made;
  perform hp.audit('mentor.offered', 'mentor:' || made);
  return made;
exception
  when unique_violation then perform hp.deny('CONFLICT');
  when check_violation or not_null_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- The organization says what it checked. Nobody vouches for themselves.
create function hp.accept_mentor(which uuid, checked jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); m hp.mentors; item jsonb;
begin
  select * into m from hp.mentors where id = which for update;
  if m.id is null or m.principal_id = me or not exists (select 1 from hp.mentor_programs p where p.id = m.program_id
      and hp.has_org_role(p.org_id, array['owner']) and hp.is_verified_org(p.org_id)) then perform hp.deny('FORBIDDEN'); end if;
  if m.state <> 'proposed' then perform hp.deny('CONFLICT'); end if;
  if jsonb_typeof(checked) <> 'array' or jsonb_array_length(checked) not between 1 and 6 then perform hp.deny('VALIDATION_ERROR'); end if;
  for item in select * from jsonb_array_elements(checked) loop
    if item->>'what' not in ('identity','references','training','interview') or (item->>'what') is null
      or (item->>'on') is null or (item->>'on')::date > current_date or (item->>'on')::date < current_date - 1096
      then perform hp.deny('VALIDATION_ERROR'); end if;
  end loop;
  update hp.mentors set state = 'active', checks = checked where id = which;
  perform hp.audit('mentor.accepted', 'mentor:' || which);
exception when datetime_field_overflow or invalid_datetime_format then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.end_mentor(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); m hp.mentors;
begin
  select * into m from hp.mentors where id = which for update;
  if m.id is null or not (m.principal_id = me or exists (select 1 from hp.mentor_programs p
      where p.id = m.program_id and hp.has_org_role(p.org_id, array['owner']))) then perform hp.deny('FORBIDDEN'); end if;
  update hp.mentors set state = 'ended' where id = which;
  update hp.mentorships set state = 'ended' where mentor_id = which and state in ('requested','active');
  perform hp.audit('mentor.ended', 'mentor:' || which);
end $$;

create function hp.mentors_in(program uuid)
returns table (id uuid, alias text, offers text, checks jsonb, checked_by text, places_left int)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  if not hp.may_connect(me) then perform hp.deny('FORBIDDEN'); end if;
  return query select m.id, m.alias, m.offers, m.checks, o.name,
      greatest(0, m.places - (select count(*)::int from hp.mentorships s where s.mentor_id = m.id and s.state = 'active'))
    from hp.mentors m join hp.mentor_programs p on p.id = m.program_id join hp.organizations o on o.id = p.org_id
    where p.id = program and p.state = 'open' and m.state = 'active' and hp.may_connect(m.principal_id)
      and o.verification_state = 'verified' and not hp.blocked_between(me, m.principal_id)
    order by m.created_at limit 100;
end $$;

create function hp.request_mentorship(which uuid, chosen_alias text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); m hp.mentors; made uuid;
begin
  perform hp.require_connection(me);
  select x.* into m from hp.mentors x join hp.mentor_programs p on p.id = x.program_id
    where x.id = which and x.state = 'active' and p.state = 'open' and hp.is_verified_org(p.org_id) for update of x;
  if m.id is null or m.principal_id = me or not hp.may_connect(m.principal_id) or hp.blocked_between(me, m.principal_id)
    then perform hp.deny('FORBIDDEN'); end if;
  if (select count(*) from hp.mentorships s where s.mentor_id = which and s.state = 'active') >= m.places
    or (select count(*) from hp.mentorships s where s.mentee_id = me and s.state = 'requested') >= 3 then perform hp.deny('CONFLICT'); end if;
  if hp.has_contact_details(chosen_alias) then perform hp.deny('VALIDATION_ERROR'); end if;
  insert into hp.mentorships (mentor_id, mentee_id, alias) values (which, me, btrim(chosen_alias)) returning id into made;
  perform hp.notify(m.principal_id, 'review', null, 'mentorship:' || made);
  perform hp.audit('mentorship.requested', 'mentorship:' || made);
  return made;
exception
  when unique_violation then perform hp.deny('CONFLICT');
  when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.answer_mentorship(which uuid, accept boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); s hp.mentorships; m hp.mentors; p hp.mentor_programs; circle uuid;
begin
  select * into s from hp.mentorships where id = which for update;
  select * into m from hp.mentors where id = s.mentor_id for update;
  if m.id is null or m.principal_id <> me then perform hp.deny('FORBIDDEN'); end if;
  if s.state <> 'requested' then perform hp.deny('CONFLICT'); end if;
  if not accept then update hp.mentorships set state = 'declined' where id = which; return null; end if;
  perform hp.require_connection(me);
  select * into p from hp.mentor_programs where id = m.program_id;
  if m.state <> 'active' or p.state <> 'open' or not hp.may_connect(s.mentee_id) or hp.blocked_between(me, s.mentee_id)
    or (select count(*) from hp.mentorships x where x.mentor_id = m.id and x.state = 'active') >= m.places
    then perform hp.deny('CONFLICT'); end if;
  insert into hp.groups (kind, name, about, rules, state) values ('mentoring', p.title, left(p.scope, 500), p.boundaries, 'open') returning id into circle;
  insert into hp.group_members (group_id, principal_id, alias) values (circle, me, m.alias),
    (circle, s.mentee_id, case when lower(btrim(s.alias)) = lower(btrim(m.alias)) then s.alias || ' 2' else s.alias end);
  update hp.mentorships set state = 'active', group_id = circle, ends_at = now() + make_interval(weeks => p.weeks) where id = which;
  perform hp.notify(s.mentee_id, 'review', null, 'mentorship.answer:' || which);
  perform hp.audit('mentorship.started', 'mentorship:' || which);
  return circle;
end $$;

create function hp.end_mentorship(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); s hp.mentorships;
begin
  select * into s from hp.mentorships where id = which for update;
  if s.id is null or not (s.mentee_id = me or exists (select 1 from hp.mentors m join hp.mentor_programs p on p.id = m.program_id
      where m.id = s.mentor_id and (m.principal_id = me or hp.has_org_role(p.org_id, array['owner']))))
    then perform hp.deny('FORBIDDEN'); end if;
  update hp.mentorships set state = 'ended' where id = which and state in ('requested','active');
  perform hp.audit('mentorship.ended', 'mentorship:' || which);
end $$;

create function hp.on_mentorship_ended() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.state = 'ended' and new.group_id is not null then
    update hp.groups set state = 'closed' where id = new.group_id and state <> 'closed'; end if;
  return null;
end $$;
create trigger mentorship_ended after update of state on hp.mentorships for each row execute function hp.on_mentorship_ended();
create function hp.on_mentoring_closed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'mentoring' and new.state = 'closed' and old.state <> 'closed' then
    update hp.mentorships set state = 'ended' where group_id = new.id and state = 'active'; end if;
  return null;
end $$;
create trigger mentoring_closed after update of state on hp.groups for each row execute function hp.on_mentoring_closed();

-- --------------------------------------------- when permission ends ----
-- Withdrawing consent, a changed age check or deleting the account ends every connection.
create function hp.disconnect(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update hp.group_members set state = 'left' where principal_id = who and state = 'active';
  update hp.posts p set state = 'withdrawn', body = null from hp.group_members m
    where m.id = p.member_id and m.principal_id = who and p.state <> 'withdrawn';
  update hp.mentors set state = 'ended' where principal_id = who and state <> 'ended';
  update hp.mentorships s set state = 'ended' where s.state in ('requested','active')
    and (s.mentee_id = who or exists (select 1 from hp.mentors m where m.id = s.mentor_id and m.principal_id = who));
end $$;

create function hp.on_connection_lost() returns trigger language plpgsql security definer set search_path = '' as $$
declare who uuid;
begin
  if tg_table_name = 'consents' then
    if new.purpose = 'adult_community' and new.state = 'withdrawn' then
      select principal_id into who from hp.policy_subjects where id = new.subject_id; end if;
  elsif tg_table_name = 'policy_subjects' then
    if old.assurance_status = 'adult' and new.assurance_status <> 'adult' then who := old.principal_id; end if;
  elsif new.account_status = 'deleted' and old.account_status <> 'deleted' then
    who := new.id;
    delete from hp.blocks where new.id in (blocker_id, blocked_id);
    delete from hp.case_reports where reporter_id = new.id;
  end if;
  if who is not null then perform hp.disconnect(who); end if;
  return null;
end $$;
create trigger connection_lost after update of state on hp.consents for each row execute function hp.on_connection_lost();
create trigger connection_lost after update of assurance_status on hp.policy_subjects for each row execute function hp.on_connection_lost();
create trigger connection_lost after update of account_status on hp.principals for each row execute function hp.on_connection_lost();

-- As before, and a person can now also remove everything they wrote in circles.
create or replace function hp.request_deletion(what text, resource uuid) returns hp.deletion_jobs
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); job hp.deletion_jobs;
begin
  if what in ('account','community_content') then
    if resource <> me then perform hp.deny('FORBIDDEN'); end if;
  elsif what = 'application' then
    if not exists (select 1 from hp.applications a where a.id = resource
        and (a.applicant_ref = hp.own_subject() or hp.is_guardian_of(a.applicant_ref))) then
      perform hp.deny('FORBIDDEN'); end if;
  elsif what = 'vault_backup' then
    -- Needs the account, not a phone: someone who lost every phone can still erase it. While
    -- a young adult's transfer is open, the guardian cannot destroy their history.
    if not exists (select 1 from hp.vaults v where v.vault_id = resource and v.owner_principal_id = me
        and not exists (select 1 from hp.transitions t where t.subject_id = v.subject_id and t.state <> 'adult_independent')) then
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
  elsif what = 'vault_backup' then
    update hp.vaults set status = 'deleting' where vault_id = resource;
    update hp.vault_grants set status = 'revoked' where vault_id = resource and status = 'active';
  elsif what = 'community_content' then perform hp.disconnect(me);
  else perform hp.withdraw_application(resource);
  end if;
  return job;
end $$;

create or replace function hp.process_deletion(job_id uuid) returns text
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
  if job.class = 'account' then
    -- A child who has just turned 18 does not lose their history because the guardian left.
    if exists (select 1 from hp.vaults v join hp.transitions t on t.subject_id = v.subject_id
        where v.owner_principal_id = job.resource_id and t.state <> 'adult_independent') then
      update hp.deletion_jobs set status = 'held', hold_reason = 'transfer_open' where request_id = job_id;
      return 'held';
    end if;
    perform hp.purge_account(job.resource_id);
  elsif job.class = 'application' then
    delete from hp.application_fields where application_id = job.resource_id;
    delete from hp.applications where id = job.resource_id;
    insert into hp.tombstones (kind, resource_id) values ('application', job.resource_id) on conflict do nothing;
  elsif job.class = 'vault_backup' then perform hp.erase_vault(job.resource_id);
  elsif job.class = 'community_content' then
    -- Evidence in an open case stays until the case and its appeal are over.
    perform hp.disconnect(job.resource_id);
  else return 'failed';
  end if;
  update hp.deletion_jobs set status = 'completed', completed_at = now(), hold_reason = null
    where request_id = job_id;
  perform hp.audit('deletion.completed', 'deletion:' || job_id);
  perform hp.emit('deletion.completed', 'deletion:' || job_id, 'deletion.completed:' || job_id);
  return 'completed';
end $$;

create function hp.run_community_work() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare ended int; closed int; erased int;
begin
  update hp.mentorships set state = 'ended' where state = 'active' and ends_at <= now();
  get diagnostics ended = row_count;
  update hp.moderation_cases set state = 'closed', closed_at = now() where state = 'actioned' and appeal_until <= now();
  get diagnostics closed = row_count;
  update hp.moderation_cases c set evidence = null, appeal = null
    where c.state = 'closed' and c.closed_at < now() - interval '180 days' and (c.evidence is not null or c.appeal is not null)
      and hp.on_hold('case:' || c.id) is null;
  get diagnostics erased = row_count;
  return jsonb_build_object('mentorships_ended', ended, 'cases_closed', closed, 'evidence_erased', erased);
end $$;

create function hp.export_connected() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor();
begin
  return jsonb_build_object(
    'circles', coalesce((select jsonb_agg(jsonb_build_object('circle', g.name, 'name_used', m.alias, 'state', m.state, 'joined_at', m.joined_at,
        'posts', (select coalesce(jsonb_agg(jsonb_build_object('text', p.body, 'state', p.state, 'created_at', p.created_at) order by p.created_at), '[]')
          from hp.posts p where p.member_id = m.id and p.body is not null)))
      from hp.group_members m join hp.groups g on g.id = m.group_id where m.principal_id = me), '[]'),
    'moderation_decisions', coalesce((select jsonb_agg(to_jsonb(d)) from hp.decisions_about_me() d), '[]'),
    'reports_you_made', coalesce((select jsonb_agg(to_jsonb(r)) from hp.my_reports() r), '[]'));
end $$;

-- ------------------------------------------------- row-level security ----
do $$ declare t text; begin
  foreach t in array array['moderation_cover','groups','group_members','posts','blocks','moderation_cases','case_reports',
      'community_suspensions','mentor_programs','mentors','mentorships'] loop
    execute format('alter table hp.%I enable row level security', t);
  end loop;
end $$;

create function hp.in_group(which uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from hp.group_members m where m.group_id = which and m.principal_id = hp.principal_id() and m.state = 'active')
$$;
grant select on hp.groups to hp_user;
create policy circles on hp.groups for select to hp_user
  using ((state in ('open','paused') and hp.connected() and (kind = 'circle' or hp.in_group(id)))
    or (kind = 'circle' and hp.is_staff('moderator')));
grant select (id, group_id, principal_id, alias, state, joined_at) on hp.group_members to hp_user;
create policy own_membership on hp.group_members for select to hp_user
  using (principal_id = hp.principal_id() and hp.is_active_principal());
grant select on hp.mentor_programs to hp_user;
create policy mentor_programs on hp.mentor_programs for select to hp_user
  using ((state = 'open' and hp.connected() and hp.is_verified_org(org_id)) or hp.has_org_role(org_id, array['owner']));
create function hp.owns_mentor_program(program uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from hp.mentor_programs p where p.id = program and hp.has_org_role(p.org_id, array['owner']))
$$;
grant select (id, program_id, principal_id, alias, offers, places, checks, state, created_at) on hp.mentors to hp_user;
create policy mentor_records on hp.mentors for select to hp_user
  using ((principal_id = hp.principal_id() and hp.is_active_principal()) or hp.owns_mentor_program(program_id));
create function hp.is_mentor(which uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select hp.is_active_principal() and exists (select 1 from hp.mentors m where m.id = which and m.principal_id = hp.principal_id())
$$;
grant select (id, mentor_id, mentee_id, alias, state, group_id, ends_at, created_at) on hp.mentorships to hp_user;
create policy mentorship_records on hp.mentorships for select to hp_user
  using ((mentee_id = hp.principal_id() and hp.is_active_principal()) or hp.is_mentor(mentor_id));
-- Posts, blocks, cases, reports and suspensions have no grant: they are read only through the functions above.

revoke execute on all functions in schema hp from public;
grant execute on function hp.connected(), hp.community_staffed(), hp.in_group(uuid), hp.is_mentor(uuid), hp.owns_mentor_program(uuid),
  hp.save_circle(uuid, jsonb), hp.set_circle_state(uuid, text), hp.join_circle(uuid, text), hp.leave_circle(uuid),
  hp.write_post(uuid, text, uuid), hp.withdraw_post(uuid), hp.read_posts(uuid, timestamptz, int),
  hp.block_member(uuid), hp.unblock_member(uuid), hp.my_blocks(), hp.report_post(uuid, text), hp.my_reports(),
  hp.moderation_queue(), hp.take_case(uuid), hp.read_case(uuid), hp.release_case(uuid), hp.decide_case(uuid, text, text, int),
  hp.escalate_case(uuid), hp.decisions_about_me(), hp.appeal_case(uuid, text), hp.decide_appeal(uuid, boolean, text),
  hp.save_mentor_program(uuid, uuid, jsonb), hp.set_mentor_program_state(uuid, text), hp.offer_mentoring(uuid, text, text, int),
  hp.accept_mentor(uuid, jsonb), hp.end_mentor(uuid), hp.mentors_in(uuid), hp.request_mentorship(uuid, text),
  hp.answer_mentorship(uuid, boolean), hp.end_mentorship(uuid), hp.export_connected() to hp_user;
grant execute on function hp.run_community_work() to hp_worker;
grant execute on function hp.set_moderation_cover(timestamptz, timestamptz), hp.end_moderation_cover() to hp_operator;
