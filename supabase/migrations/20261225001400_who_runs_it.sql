-- Before somebody sends answers to a program, she has to know who will read them. Until now
-- only the organization's own members could see its name. This tells the name of a verified
-- organization behind an open program, and keeps telling it to a person who applied there or
-- was in one of its mentorships, so that her own list stays readable after the program closed.
create function hp.program_label(program uuid) returns table (title text, organizer text)
language sql stable security definer set search_path = '' as $$
  select p.title, o.name from hp.programs p join hp.organizations o on o.id = p.org_id
  where p.id = program and hp.is_active_principal() and (
    (p.state = 'open' and hp.is_verified_org(p.org_id))
    or hp.has_org_role(p.org_id, array['owner','author','reviewer'])
    or exists (select 1 from hp.applications a where a.program_id = p.id
      and (a.applicant_ref = hp.own_subject() or hp.is_guardian_of(a.applicant_ref))))
$$;

create function hp.mentor_program_label(program uuid) returns table (title text, organizer text)
language sql stable security definer set search_path = '' as $$
  select p.title, o.name from hp.mentor_programs p join hp.organizations o on o.id = p.org_id
  where p.id = program and hp.is_active_principal() and (
    (p.state = 'open' and hp.is_verified_org(p.org_id))
    or hp.has_org_role(p.org_id, array['owner'])
    or exists (select 1 from hp.mentors m where m.program_id = p.id and (m.principal_id = hp.principal_id()
      or exists (select 1 from hp.mentorships s where s.mentor_id = m.id and s.mentee_id = hp.principal_id()))))
$$;

-- What a person sees of a mentor she asked, and a mentor of a program, outside that program's page.
create function hp.my_mentorships() returns table (id uuid, mentor_id uuid, program_title text, organizer text, mentor_name text,
  alias text, state text, circle_id uuid, ends_at timestamptz, you_asked boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, s.mentor_id, p.title, o.name, m.alias, s.alias, s.state, s.group_id, s.ends_at, s.mentee_id = hp.principal_id()
  from hp.mentorships s join hp.mentors m on m.id = s.mentor_id join hp.mentor_programs p on p.id = m.program_id
    join hp.organizations o on o.id = p.org_id
  where hp.is_active_principal() and hp.principal_id() in (s.mentee_id, m.principal_id)
  order by s.created_at desc limit 200
$$;

revoke execute on all functions in schema hp from public;
grant execute on function hp.program_label(uuid), hp.mentor_program_label(uuid), hp.my_mentorships() to hp_user;
