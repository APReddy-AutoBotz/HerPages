-- Activities that a second person approved (FR-026). Only HerPages' own editors write them:
-- no organization and no AI output has a way in. The phone reads them like the published
-- listings, without saying who asks.

create table hp.activities (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(title) between 1 and 120),
  purpose text not null check (length(purpose) between 1 and 300),
  -- What it is about, in the same words she can choose from. Never what anybody chose.
  themes text[] not null check (cardinality(themes) between 1 and 4 and themes <@ array[
    'art','writing','science','technology','music','sport','nature','cooking','languages','work','business','volunteering']),
  min_age int not null check (min_age between 0 and 120),
  max_age int check (max_age between 0 and 120),
  minutes int not null check (minutes between 1 and 600),
  materials text not null check (length(materials) between 1 and 500),
  steps text[] not null check (cardinality(steps) between 1 and 8),
  adaptations text not null check (length(adaptations) between 1 and 500),
  -- Null says that nothing needs care, which the second editor confirms.
  safety text check (length(safety) between 1 and 500),
  source text not null check (length(source) between 1 and 500),
  status text not null default 'draft' check (status in ('draft','under_review','published','suspended','archived')),
  verified_at timestamptz,
  next_review_at timestamptz,
  revision int not null default 1,
  author_id uuid not null references hp.principals(id),
  updated_at timestamptz not null default now(),
  check (max_age is null or min_age <= max_age),
  check (status <> 'published' or (verified_at is not null and next_review_at is not null))
);
create index on hp.activities (status, next_review_at);

create table hp.activity_revisions (
  activity_id uuid not null references hp.activities(id),
  revision int not null,
  content jsonb not null,
  author_id uuid not null references hp.principals(id),
  created_at timestamptz not null default now(),
  primary key (activity_id, revision)
);
create table hp.activity_reviews (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references hp.activities(id),
  revision int not null,
  reviewer_id uuid not null references hp.principals(id),
  decision text not null check (decision in ('published','changes_requested','suspended','archived','rechecked')),
  reason text not null check (length(reason) between 3 and 1000),
  decided_at timestamptz not null default now()
);
create index on hp.activity_reviews (activity_id, decided_at);

-- Creates (which is null) or changes one. Changing a published one takes it back until
-- somebody else has looked again.
create function hp.save_activity(which uuid, expected_revision int, content jsonb) returns hp.activities
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); a hp.activities; n hp.activities;
begin
  if not hp.is_staff('editor') then perform hp.deny('FORBIDDEN'); end if;
  if which is not null then
    select * into a from hp.activities where id = which for update;
    if a.id is null then perform hp.deny('FORBIDDEN'); end if;
    if a.revision is distinct from expected_revision or a.status = 'archived' then perform hp.deny('CONFLICT'); end if;
  end if;
  n := jsonb_populate_record(null::hp.activities, jsonb_build_object(
    'title', btrim(content->>'title'), 'purpose', btrim(content->>'purpose'), 'themes', content->'themes',
    'min_age', content->'min_age', 'max_age', content->'max_age', 'minutes', content->'minutes',
    'materials', btrim(content->>'materials'), 'steps', content->'steps', 'adaptations', btrim(content->>'adaptations'),
    'safety', nullif(btrim(content->>'safety'), ''), 'source', btrim(content->>'source')));
  if exists (select 1 from unnest(n.steps) s where s is null or length(btrim(s)) not between 1 and 300) then
    perform hp.deny('VALIDATION_ERROR'); end if;
  if which is null then
    insert into hp.activities (title, purpose, themes, min_age, max_age, minutes, materials, steps, adaptations, safety, source, author_id)
      values (n.title, n.purpose, n.themes, n.min_age, n.max_age, n.minutes, n.materials, n.steps, n.adaptations, n.safety, n.source, me)
      returning * into a;
  else
    update hp.activities set title = n.title, purpose = n.purpose, themes = n.themes, min_age = n.min_age, max_age = n.max_age,
      minutes = n.minutes, materials = n.materials, steps = n.steps, adaptations = n.adaptations, safety = n.safety, source = n.source,
      author_id = me, revision = a.revision + 1, status = case when a.status = 'published' then 'under_review' else 'draft' end,
      verified_at = null, next_review_at = null, updated_at = now()
      where id = which returning * into a;
  end if;
  insert into hp.activity_revisions (activity_id, revision, content, author_id) values (a.id, a.revision, content, me);
  perform hp.audit('activity.saved', 'activity:' || a.id);
  return a;
exception when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
  perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.submit_activity(which uuid, expected_revision int) returns hp.activities
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); a hp.activities;
begin
  if not hp.is_staff('editor') then perform hp.deny('FORBIDDEN'); end if;
  update hp.activities set status = 'under_review', updated_at = now()
    where id = which and revision = expected_revision and status = 'draft' returning * into a;
  if a.id is null then perform hp.deny('CONFLICT'); end if;
  perform hp.audit('activity.submitted', 'activity:' || a.id);
  return a;
end $$;

create function hp.decide_activity(which uuid, expected_revision int, outcome text, why text, review_in_days int default 180)
returns hp.activities language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); a hp.activities;
begin
  if not hp.is_staff('editor') then perform hp.deny('FORBIDDEN'); end if;
  if outcome is null or outcome not in ('published','rechecked','changes_requested','suspended','archived')
     or length(btrim(coalesce(why, ''))) < 3 or review_in_days not between 1 and 365 then perform hp.deny('VALIDATION_ERROR'); end if;
  select * into a from hp.activities where id = which for update;
  if a.id is null then perform hp.deny('FORBIDDEN'); end if;
  if a.revision is distinct from expected_revision then perform hp.deny('CONFLICT'); end if;
  if outcome in ('published','rechecked') then
    -- Four eyes: nobody who wrote any version of it.
    if exists (select 1 from hp.activity_revisions r where r.activity_id = a.id and r.author_id = me) then perform hp.deny('FORBIDDEN'); end if;
    if a.status <> (case outcome when 'published' then 'under_review' else 'published' end) then perform hp.deny('CONFLICT'); end if;
    update hp.activities set status = 'published', verified_at = now(), updated_at = now(),
      next_review_at = now() + make_interval(days => review_in_days) where id = which returning * into a;
  else
    if a.status = 'archived' or (outcome = 'changes_requested' and a.status <> 'under_review') then perform hp.deny('CONFLICT'); end if;
    update hp.activities set status = case outcome when 'changes_requested' then 'draft' else outcome end, updated_at = now()
      where id = which returning * into a;
  end if;
  insert into hp.activity_reviews (activity_id, revision, reviewer_id, decision, reason) values (a.id, a.revision, me, outcome, btrim(why));
  perform hp.audit('activity.decided', 'activity:' || a.id, outcome);
  return a;
end $$;

-- Not looked at in time: back to an editor. The reading rule below already stopped offering it.
create function hp.run_activity_work() returns int
language sql security definer set search_path = '' as $$
  with due as (update hp.activities set status = 'under_review', updated_at = now()
    where status = 'published' and next_review_at <= now() returning id)
  select count(*)::int from due
$$;

alter table hp.activities enable row level security;
alter table hp.activity_revisions enable row level security;
alter table hp.activity_reviews enable row level security;
-- The public sees nothing about who wrote or checked one.
grant select (id, title, purpose, themes, min_age, max_age, minutes, materials, steps, adaptations, safety, source,
  status, verified_at, next_review_at) on hp.activities to hp_public;
create policy published on hp.activities for select to hp_public using (status = 'published' and next_review_at > now());
grant select on hp.activities, hp.activity_revisions, hp.activity_reviews to hp_user;
create policy desk on hp.activities for select to hp_user using (hp.is_staff('editor'));
create policy desk_revisions on hp.activity_revisions for select to hp_user using (hp.is_staff('editor'));
create policy desk_reviews on hp.activity_reviews for select to hp_user using (hp.is_staff('editor'));

revoke execute on all functions in schema hp from public;
grant execute on function hp.save_activity(uuid, int, jsonb), hp.submit_activity(uuid, int),
  hp.decide_activity(uuid, int, text, text, int) to hp_user;
grant execute on function hp.run_activity_work() to hp_worker;
