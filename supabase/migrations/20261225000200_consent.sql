-- Age assurance, guardian relationships and purpose-specific consent.
-- FR-016, FR-017, FR-018, FR-020. Nobody can mark themselves an adult or a guardian:
-- only the assurance adapter role can, and it records a reference, not a document.

create table hp.relationships (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references hp.principals(id),
  subject_id uuid not null references hp.policy_subjects(id),
  role text not null check (role in ('guardian')),
  state text not null default 'assurance_pending'
    check (state in ('proposed','assurance_pending','active','suspended','revoked')),
  starts_at timestamptz,
  expires_at timestamptz,
  evidence_ref text,
  created_at timestamptz not null default now(),
  check (state <> 'active' or (evidence_ref is not null and starts_at is not null))
);
-- One live relationship of a kind between two people.
create unique index relationships_one_live on hp.relationships (actor_id, subject_id, role)
  where state <> 'revoked';
create index on hp.relationships (actor_id, subject_id, state);
create index on hp.relationships (subject_id, state);

-- Wording a person agreed to. No current notice means no consent can be recorded,
-- so a fresh deployment cannot collect consent on unreviewed text.
create table hp.notices (
  purpose text not null,
  version text not null check (length(version) between 1 and 40),
  text_sha256 text not null check (text_sha256 ~ '^[a-f0-9]{64}$'),
  is_current boolean not null default false,
  reviewed_by text not null,
  primary key (purpose, version)
);
create unique index notices_one_current on hp.notices (purpose) where is_current;

create table hp.consents (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references hp.principals(id),
  subject_id uuid not null references hp.policy_subjects(id),
  purpose text not null check (purpose in (
    'service_account','child_history','encrypted_backup','minor_participation',
    'program_application','adult_community','adult_ai_selected','adult_safety_session')),
  -- Limits a consent to one program or one session where the purpose needs it.
  scope_ref uuid,
  notice_version text not null,
  policy_version text not null default 'draft-1',
  assurance_reference text not null,
  granted_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  state text not null default 'active' check (state in ('active','withdrawn','superseded')),
  foreign key (purpose, notice_version) references hp.notices (purpose, version),
  check ((state = 'withdrawn') = (withdrawn_at is not null)),
  check ((purpose = 'program_application') = (scope_ref is not null))
);
create unique index consents_one_active on hp.consents
  (subject_id, purpose, coalesce(scope_ref, '00000000-0000-0000-0000-000000000000'::uuid))
  where state = 'active';
create index on hp.consents (subject_id, purpose, withdrawn_at);
create index on hp.consents (actor_id);

-- A receipt is history. It can end once; nothing else about it can ever change.
create function hp.protect_receipt() returns trigger language plpgsql
set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'consent receipts are append-only'; end if;
  if old.state <> 'active' or new.state = 'active'
     or (new.id, new.actor_id, new.subject_id, new.purpose, new.notice_version,
         new.policy_version, new.assurance_reference, new.granted_at)
        is distinct from
        (old.id, old.actor_id, old.subject_id, old.purpose, old.notice_version,
         old.policy_version, old.assurance_reference, old.granted_at)
     or new.scope_ref is distinct from old.scope_ref then
    raise exception 'consent receipts are append-only';
  end if;
  return new;
end $$;
create trigger protect_receipt before update or delete on hp.consents
  for each row execute function hp.protect_receipt();

-- -------------------------------------------------------------- checks ----
create function hp.is_guardian_of(subject uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select hp.is_assured_adult(hp.principal_id()) and exists (
    select 1 from hp.relationships r join hp.policy_subjects s on s.id = r.subject_id
    where r.actor_id = hp.principal_id() and r.subject_id = subject and r.role = 'guardian'
      and r.state = 'active' and r.starts_at <= now()
      and (r.expires_at is null or r.expires_at > now())
      -- A guardian's authority ends when the young person is an adult.
      and s.assurance_status = 'minor')
$$;

-- Is there a live consent for this purpose, given by someone who may still give it?
create function hp.has_consent(subject uuid, wanted text, scope uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from hp.consents c
    join hp.policy_subjects s on s.id = c.subject_id
    join hp.principals a on a.id = c.actor_id and a.account_status = 'active'
    where c.subject_id = subject and c.purpose = wanted and c.state = 'active'
      and c.scope_ref is not distinct from scope
      and (
        (s.principal_id = c.actor_id and s.assurance_status = 'adult')
        or (s.assurance_status = 'minor' and exists (
          select 1 from hp.relationships r
          where r.actor_id = c.actor_id and r.subject_id = c.subject_id and r.role = 'guardian'
            and r.state = 'active' and (r.expires_at is null or r.expires_at > now())))
      ))
$$;

-- ------------------------------------------------------------ commands ----
-- A guardian asks to be recognised for a child. Creates an empty subject with no name
-- and no birthday, and a relationship that means nothing until it is verified.
create function hp.propose_guardianship() returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); child uuid; made uuid;
begin
  if not hp.is_assured_adult(me) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if (select count(*) from hp.relationships where actor_id = me and state = 'assurance_pending') >= 10
    then perform hp.deny('RATE_LIMITED'); end if;
  insert into hp.policy_subjects default values returning id into child;
  insert into hp.relationships (actor_id, subject_id, role) values (me, child, 'guardian')
    returning id into made;
  perform hp.audit('relationship.proposed', 'relationship:' || made);
  return made;
end $$;

create function hp.end_dependent_work(actor uuid, subject uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  for c in update hp.consents set state = 'withdrawn', withdrawn_at = now()
      where actor_id = actor and subject_id = subject and state = 'active' returning id loop
    perform hp.emit('consent.withdrawn', 'consent:' || c.id, 'consent.withdrawn:' || c.id);
  end loop;
end $$;

-- Either side can stop a guardian relationship at once. Starting it again needs a
-- fresh verification. The other side is not notified: it may be the source of risk.
create function hp.suspend_relationship(rel uuid, permanently boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); r hp.relationships;
begin
  select * into r from hp.relationships where id = rel for update;
  if r.id is null or not (r.actor_id = me or r.subject_id = hp.own_subject()) then
    perform hp.deny('FORBIDDEN');
  end if;
  if r.state = 'revoked' or (r.state = 'suspended' and not permanently) then return; end if;
  update hp.relationships set state = case when permanently then 'revoked' else 'suspended' end
    where id = rel;
  perform hp.end_dependent_work(r.actor_id, r.subject_id);
  perform hp.audit(case when permanently then 'relationship.revoked' else 'relationship.suspended' end,
    'relationship:' || rel);
  perform hp.emit('relationship.suspended', 'relationship:' || rel,
    'relationship.suspended:' || rel || ':' || case when permanently then 'final' else gen_random_uuid()::text end);
end $$;

create function hp.record_consent(
  subject uuid, wanted text, notice text, assurance text, scope uuid default null
) returns hp.consents language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); s hp.policy_subjects; existing hp.consents; made hp.consents;
  expected text;
begin
  select * into s from hp.policy_subjects where id = subject for share;
  if s.id is null then perform hp.deny('FORBIDDEN'); end if;

  if s.principal_id = me then
    -- Someone consenting for themselves must be an assured adult.
    if wanted in ('child_history','minor_participation') then perform hp.deny('FORBIDDEN'); end if;
    if s.assurance_status <> 'adult' then perform hp.deny('ASSURANCE_REQUIRED'); end if;
    expected := s.assurance_reference;
  else
    if not hp.is_guardian_of(subject) then perform hp.deny('FORBIDDEN'); end if;
    -- A guardian can never consent a child into adult features or cloud AI.
    if wanted not in ('child_history','encrypted_backup','minor_participation','program_application')
      then perform hp.deny('FORBIDDEN'); end if;
    select r.evidence_ref into expected from hp.relationships r
      where r.actor_id = me and r.subject_id = subject and r.state = 'active';
  end if;
  -- The reference has to be the one on file, so a client cannot invent its own evidence.
  if assurance is distinct from expected then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if not exists (select 1 from hp.notices n
      where n.purpose = wanted and n.version = notice and n.is_current)
    then perform hp.deny('VALIDATION_ERROR'); end if;

  select * into existing from hp.consents c
    where c.subject_id = subject and c.purpose = wanted and c.state = 'active'
      and c.scope_ref is not distinct from scope for update;
  if existing.id is not null then
    if existing.notice_version = notice and existing.actor_id = me
       and existing.assurance_reference = assurance then return existing; end if;
    update hp.consents set state = 'superseded' where id = existing.id;
  end if;
  insert into hp.consents (actor_id, subject_id, purpose, scope_ref, notice_version, assurance_reference)
    values (me, subject, wanted, scope, notice, assurance) returning * into made;
  perform hp.audit('consent.recorded', 'consent:' || made.id);
  return made;
end $$;

create function hp.withdraw_consent(receipt uuid) returns hp.consents
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); c hp.consents;
begin
  select * into c from hp.consents where id = receipt for update;
  if c.id is null or not (
      c.actor_id = me or c.subject_id = hp.own_subject() or hp.is_guardian_of(c.subject_id))
    then perform hp.deny('FORBIDDEN'); end if;
  if c.state <> 'active' then return c; end if;   -- withdrawing twice is not an error
  update hp.consents set state = 'withdrawn', withdrawn_at = now() where id = receipt returning * into c;
  perform hp.audit('consent.withdrawn', 'consent:' || c.id);
  perform hp.emit('consent.withdrawn', 'consent:' || c.id, 'consent.withdrawn:' || c.id);
  return c;
end $$;

-- ---------------------------------------------- assurance adapter only ----
create function hp.record_age_assurance(
  subject uuid, outcome text, reference text, review_at timestamptz default null
) returns void language plpgsql security definer set search_path = '' as $$
declare was text; r record;
begin
  if outcome not in ('adult','minor','unknown','disputed') then perform hp.deny('VALIDATION_ERROR'); end if;
  if outcome in ('adult','minor') and coalesce(length(reference), 0) < 8 then
    perform hp.deny('VALIDATION_ERROR'); end if;
  select assurance_status into was from hp.policy_subjects where id = subject for update;
  if not found then perform hp.deny('VALIDATION_ERROR'); end if;
  update hp.policy_subjects set assurance_status = outcome, assurance_reference = reference,
    next_transition_at = review_at, assessed_at = now() where id = subject;
  if was is distinct from outcome then
    -- Any change of status ends consent given under the old one.
    for r in update hp.consents set state = 'withdrawn', withdrawn_at = now()
        where subject_id = subject and state = 'active' returning id loop
      perform hp.emit('consent.withdrawn', 'consent:' || r.id, 'consent.withdrawn:' || r.id);
    end loop;
    if outcome <> 'minor' then
      for r in update hp.relationships set state = 'suspended'
          where subject_id = subject and role = 'guardian' and state = 'active' returning id loop
        perform hp.emit('relationship.suspended', 'relationship:' || r.id,
          'relationship.suspended:' || r.id || ':' || gen_random_uuid());
      end loop;
    end if;
    if outcome <> 'adult' then
      -- Someone no longer assured as an adult stops acting as a guardian or as staff.
      for r in update hp.relationships rel set state = 'suspended' from hp.policy_subjects s
          where s.id = subject and rel.actor_id = s.principal_id and rel.state = 'active'
          returning rel.id loop
        perform hp.emit('relationship.suspended', 'relationship:' || r.id,
          'relationship.suspended:' || r.id || ':' || gen_random_uuid());
      end loop;
      update hp.staff_roles st set revoked_at = now() from hp.policy_subjects s
        where s.id = subject and st.principal_id = s.principal_id and st.revoked_at is null;
    end if;
  end if;
  perform hp.audit('assurance.recorded', 'subject:' || subject, outcome);
end $$;

create function hp.verify_guardianship(rel uuid, approved boolean, reference text, until timestamptz default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r hp.relationships;
begin
  select * into r from hp.relationships where id = rel for update;
  if r.id is null or r.state not in ('proposed','assurance_pending','suspended') then
    perform hp.deny('CONFLICT'); end if;
  if approved then
    if coalesce(length(reference), 0) < 8 then perform hp.deny('VALIDATION_ERROR'); end if;
    if not hp.is_assured_adult(r.actor_id) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
    if not exists (select 1 from hp.policy_subjects s
        where s.id = r.subject_id and s.assurance_status = 'minor') then
      perform hp.deny('ASSURANCE_REQUIRED'); end if;
    update hp.relationships set state = 'active', evidence_ref = reference, starts_at = now(),
      expires_at = until where id = rel;
  else
    update hp.relationships set state = 'revoked' where id = rel;
  end if;
  perform hp.audit('relationship.verified', 'relationship:' || rel,
    case when approved then 'approved' else 'declined' end);
end $$;

-- ------------------------------------------------- row-level security ----
alter table hp.relationships enable row level security;
alter table hp.notices enable row level security;
alter table hp.consents enable row level security;

grant select (id, actor_id, subject_id, role, state, starts_at, expires_at, created_at)
  on hp.relationships to hp_user;
create policy involved on hp.relationships for select to hp_user
  using (hp.is_active_principal() and (actor_id = hp.principal_id() or subject_id = hp.own_subject()));

grant select on hp.notices to hp_user, hp_public;
create policy current_notices on hp.notices for select to hp_user, hp_public using (is_current);

grant select on hp.consents to hp_user;
create policy own_receipts on hp.consents for select to hp_user
  using (hp.is_active_principal() and (actor_id = hp.principal_id()
    or subject_id = hp.own_subject() or hp.is_guardian_of(subject_id)));

-- A verified guardian sees the child's assurance state, never a birthday.
create policy guardian_sees_child on hp.policy_subjects for select to hp_user
  using (hp.is_guardian_of(id));

-- PostgreSQL lets everyone run a new function unless told otherwise.
revoke execute on all functions in schema hp from public;
grant execute on function hp.is_guardian_of(uuid), hp.has_consent(uuid, text, uuid),
  hp.propose_guardianship(), hp.suspend_relationship(uuid, boolean),
  hp.record_consent(uuid, text, text, text, uuid), hp.withdraw_consent(uuid) to hp_user;
grant execute on function hp.record_age_assurance(uuid, text, text, timestamptz),
  hp.verify_guardianship(uuid, boolean, text, timestamptz) to hp_assurance;
