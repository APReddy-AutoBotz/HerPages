-- Applications a person chooses to send to one program. FR-034, FR-035.

create table hp.programs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references hp.organizations(id),
  title text not null check (length(title) between 1 and 180),
  min_age int check (min_age between 0 and 120),
  max_age int check (max_age between 0 and 120),
  -- The only questions this program may ask.
  allowed_fields text[] not null check (cardinality(allowed_fields) between 1 and 12),
  retention_days int not null default 90 check (retention_days between 7 and 365),
  state text not null default 'draft' check (state in ('draft','open','closed')),
  created_at timestamptz not null default now()
);
create index on hp.programs (org_id, state);

create table hp.applications (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references hp.programs(id),
  applicant_ref uuid not null references hp.policy_subjects(id),
  submitted_by uuid not null references hp.principals(id),
  consent_id uuid not null references hp.consents(id),
  state text not null default 'submitted'
    check (state in ('submitted','in_review','accepted','declined','withdrawn')),
  submitted_at timestamptz not null default now(),
  retention_until timestamptz not null
);
create unique index applications_one_live on hp.applications (program_id, applicant_ref)
  where state <> 'withdrawn';
create index on hp.applications (program_id, state, id);
create index on hp.applications (consent_id);

create table hp.application_fields (
  application_id uuid not null references hp.applications(id) on delete cascade,
  field_name text not null,
  value_class text not null default 'personal' check (value_class in ('personal','statement')),
  -- Encrypted by the API with a key the database does not hold.
  encrypted_value bytea not null check (octet_length(encrypted_value) between 29 and 12000),
  primary key (application_id, field_name)
);

-- One report a day per program, so repeated queries cannot be subtracted from each other.
create table hp.program_reports (
  program_id uuid not null references hp.programs(id),
  as_of date not null default current_date,
  body jsonb not null,
  primary key (program_id, as_of)
);

create function hp.known_fields() returns text[] language sql immutable set search_path = '' as $$
  select array['display_name','contact_email','school_or_employer','field_of_study',
    'statement','support_needed','guardian_contact_email']
$$;

create function hp.save_program(org uuid, program uuid, content jsonb) returns hp.programs
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); p hp.programs; fields text[];
begin
  if not hp.has_org_role(org, array['owner','author']) or not hp.is_verified_org(org) then
    perform hp.deny('FORBIDDEN'); end if;
  select array_agg(distinct f) into fields from jsonb_array_elements_text(content->'allowed_fields') f;
  if fields is null or not fields <@ hp.known_fields() then perform hp.deny('VALIDATION_ERROR'); end if;
  if program is null then
    insert into hp.programs (org_id, title, min_age, max_age, allowed_fields, retention_days)
    values (org, btrim(content->>'title'), (content->>'min_age')::int, (content->>'max_age')::int, fields,
      coalesce((content->>'retention_days')::int, 90)) returning * into p;
  else
    select * into p from hp.programs where id = program and org_id = org for update;
    if p.id is null then perform hp.deny('FORBIDDEN'); end if;
    -- What applicants agreed to share cannot be widened after opening.
    if p.state <> 'draft' then perform hp.deny('CONFLICT'); end if;
    update hp.programs set title = btrim(content->>'title'), min_age = (content->>'min_age')::int,
      max_age = (content->>'max_age')::int, allowed_fields = fields,
      retention_days = coalesce((content->>'retention_days')::int, 90) where id = program returning * into p;
  end if;
  perform hp.audit('program.saved', 'program:' || p.id);
  return p;
exception when check_violation or not_null_violation or invalid_text_representation
  or invalid_parameter_value then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.set_program_state(program uuid, wanted text) returns void
language plpgsql security definer set search_path = '' as $$
declare p hp.programs;
begin
  perform hp.actor();
  select * into p from hp.programs where id = program for update;
  if p.id is null or not hp.has_org_role(p.org_id, array['owner']) or not hp.is_verified_org(p.org_id) then
    perform hp.deny('FORBIDDEN'); end if;
  if (p.state, wanted) not in (('draft','open'), ('open','closed'), ('closed','open')) then
    perform hp.deny('CONFLICT'); end if;
  update hp.programs set state = wanted where id = program;
  perform hp.audit('program.state', 'program:' || program, wanted);
end $$;

-- The same question every partner read asks: right organization, right role, still
-- verified, and consent still standing at this moment.
create function hp.partner_may_read(app hp.applications) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.state <> 'withdrawn' and app.retention_until > now() and exists (
    select 1 from hp.programs p where p.id = app.program_id
      and hp.has_org_role(p.org_id, array['owner','reviewer']) and hp.is_verified_org(p.org_id))
    and hp.has_consent(app.applicant_ref, 'program_application', app.program_id)
$$;

create function hp.submit_application(program uuid, applicant uuid, fields jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); p hp.programs; c uuid; made uuid; names text[]; s hp.policy_subjects;
begin
  select * into p from hp.programs where id = program for share;
  if p.id is null or p.state <> 'open' or not hp.is_verified_org(p.org_id) then
    perform hp.deny('FORBIDDEN'); end if;
  select * into s from hp.policy_subjects where id = applicant;
  if s.id is null or not (s.principal_id = me or hp.is_guardian_of(applicant)) then
    perform hp.deny('FORBIDDEN'); end if;
  if s.assurance_status not in ('adult','minor') then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  select id into c from hp.consents where subject_id = applicant and purpose = 'program_application'
    and scope_ref = program and state = 'active';
  if c is null or not hp.has_consent(applicant, 'program_application', program) then
    perform hp.deny('CONSENT_REQUIRED'); end if;
  select array_agg(k) into names from jsonb_object_keys(fields) k;
  if names is null or not names <@ p.allowed_fields then perform hp.deny('VALIDATION_ERROR'); end if;
  insert into hp.applications (program_id, applicant_ref, submitted_by, consent_id, retention_until)
    values (program, applicant, me, c, now() + make_interval(days => p.retention_days)) returning id into made;
  insert into hp.application_fields (application_id, field_name, value_class, encrypted_value)
    select made, f.key, case when f.key in ('statement','support_needed') then 'statement' else 'personal' end,
      decode(f.value, 'base64') from jsonb_each_text(fields) f;
  perform hp.audit('application.submitted', 'application:' || made);
  return made;
exception
  when unique_violation then perform hp.deny('CONFLICT');
  when check_violation or invalid_parameter_value then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.withdraw_application(application uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a hp.applications;
begin
  perform hp.actor();
  select * into a from hp.applications where id = application;
  if a.id is null or not (a.applicant_ref = hp.own_subject() or hp.is_guardian_of(a.applicant_ref)) then
    perform hp.deny('FORBIDDEN'); end if;
  if a.state = 'withdrawn' then return; end if;
  -- Withdrawing the application withdraws the consent; the trigger below does the rest.
  update hp.consents set state = 'withdrawn', withdrawn_at = now()
    where id = a.consent_id and state = 'active';
  if found then
    perform hp.emit('consent.withdrawn', 'consent:' || a.consent_id, 'consent.withdrawn:' || a.consent_id);
  else perform hp.close_applications(a.applicant_ref, a.program_id); end if;
  perform hp.audit('application.withdrawn', 'application:' || application);
end $$;

-- Whenever a consent ends, however it ends, applications resting on it end in the
-- same transaction and their answers are erased.
create function hp.close_applications(applicant uuid, program uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from hp.application_fields f using hp.applications a
    where a.id = f.application_id and a.applicant_ref = applicant and a.program_id = program;
  update hp.applications set state = 'withdrawn'
    where applicant_ref = applicant and program_id = program and state <> 'withdrawn';
end $$;
create function hp.on_consent_ended() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if new.state = 'withdrawn' and new.purpose = 'program_application' then
    perform hp.close_applications(new.subject_id, new.scope_ref);
  end if;
  return null;
end $$;
create trigger consent_ended after update of state on hp.consents
  for each row execute function hp.on_consent_ended();

create function hp.decide_application(application uuid, wanted text) returns void
language plpgsql security definer set search_path = '' as $$
declare a hp.applications;
begin
  perform hp.actor();
  select * into a from hp.applications where id = application for update;
  if a.id is null or not hp.partner_may_read(a) then perform hp.deny('FORBIDDEN'); end if;
  if wanted not in ('in_review','accepted','declined') or a.state not in ('submitted','in_review') then
    perform hp.deny('CONFLICT'); end if;
  update hp.applications set state = wanted where id = application;
  perform hp.notify(a.submitted_by, 'application', a.consent_id, 'application:' || application || ':' || wanted);
  perform hp.audit('application.decided', 'application:' || application, wanted);
end $$;

-- Reading someone's answers leaves a trace.
create function hp.open_application(application uuid)
returns table (field_name text, encrypted_value bytea)
language plpgsql security definer set search_path = '' as $$
declare a hp.applications;
begin
  perform hp.actor();
  select * into a from hp.applications where id = application;
  if a.id is null or not hp.partner_may_read(a) then perform hp.deny('FORBIDDEN'); end if;
  perform hp.audit('application.opened', 'application:' || application);
  return query select f.field_name, f.encrypted_value from hp.application_fields f
    where f.application_id = application order by f.field_name;
end $$;

-- Totals only, with no filters and fixed for the day. Every count under 10, including
-- zero, reads "under 10"; the rest are rounded down to tens. Because the total is rounded
-- too, subtracting the others from it does not reveal a small count.
create function hp.program_report(program uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p hp.programs; report jsonb; total int;
begin
  perform hp.actor();
  select * into p from hp.programs where id = program for update;
  if p.id is null or not hp.has_org_role(p.org_id, array['owner','reviewer']) or not hp.is_verified_org(p.org_id)
    then perform hp.deny('FORBIDDEN'); end if;
  select body into report from hp.program_reports where program_id = program and as_of = current_date;
  if report is not null then return report; end if;
  with counts as (
    select st.name, count(a.id)::int as n
    from unnest(array['submitted','in_review','accepted','declined']) st(name)
    left join hp.applications a on a.program_id = program and a.state = st.name
    group by st.name)
  select sum(n)::int,
    jsonb_object_agg(name, case when n >= 10 then to_jsonb(n / 10 * 10) else '"under 10"'::jsonb end)
    into total, report from counts;
  report := jsonb_build_object('as_of', current_date, 'by_state', report,
    'total', case when total < 10 then '"under 10"'::jsonb else to_jsonb(total / 10 * 10) end);
  insert into hp.program_reports (program_id, body) values (program, report);
  perform hp.audit('program.reported', 'program:' || program);
  return report;
end $$;

alter table hp.programs enable row level security;
alter table hp.applications enable row level security;
alter table hp.application_fields enable row level security;
alter table hp.program_reports enable row level security;

grant select (id, org_id, title, min_age, max_age, allowed_fields, retention_days, state) on hp.programs to hp_user;
create policy open_programs on hp.programs for select to hp_user
  using ((state = 'open' and hp.is_active_principal() and hp.is_verified_org(org_id))
    or hp.has_org_role(org_id, array['owner','author','reviewer']));

grant select (id, program_id, applicant_ref, state, submitted_at, retention_until) on hp.applications to hp_user;
create policy own_applications on hp.applications for select to hp_user
  using (hp.is_active_principal() and (applicant_ref = hp.own_subject() or hp.is_guardian_of(applicant_ref)));
create policy partner_applications on hp.applications for select to hp_user
  using (hp.partner_may_read(applications));
-- application_fields has no grant: answers are read only through hp.open_application.

-- PostgreSQL lets everyone run a new function unless told otherwise.
revoke execute on all functions in schema hp from public;
grant execute on function hp.save_program(uuid, uuid, jsonb), hp.set_program_state(uuid, text),
  hp.partner_may_read(hp.applications), hp.submit_application(uuid, uuid, jsonb),
  hp.withdraw_application(uuid), hp.decide_application(uuid, text), hp.open_application(uuid),
  hp.program_report(uuid) to hp_user;
