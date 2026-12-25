-- Encrypted backup, phone enrolment, adulthood transfer and delegation.
-- FR-009 to FR-013, FR-019, FR-020, FR-022. The service stores opaque ids, sizes and
-- hashes of ciphertext. It holds no key and nothing it could read.

-- ------------------------------------------------------------- devices ----
-- public_key receives keys (X25519); signing_key proves which phone is asking (Ed25519).
alter table hp.devices add column signing_key text not null default ''
  check (length(signing_key) between 0 and 200);
create unique index devices_one_signing_key on hp.devices (signing_key) where signing_key <> '';

-- A signed proof can be used once.
create table hp.used_proofs (
  proof_id text primary key check (length(proof_id) between 16 and 200),
  seen_at timestamptz not null default now()
);

create function hp.use_proof(proof text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into hp.used_proofs (proof_id) values (proof) on conflict do nothing;
  return found;
end $$;

-- ---------------------------------------------------------------- vaults ----
create table hp.vaults (
  vault_id uuid primary key,
  -- The account in charge. For a child's vault that is the guardian, until adulthood.
  owner_principal_id uuid not null references hp.principals(id),
  subject_id uuid not null references hp.policy_subjects(id),
  status text not null default 'active' check (status in ('active','deleting')),
  key_epoch int not null default 1 check (key_epoch >= 1),
  -- Public half of a key derived from the recovery words. Lets a new phone prove the
  -- words are known without sending them.
  recovery_key text not null check (length(recovery_key) between 40 and 200),
  -- Set after a change of owner: no new backup until the keys are new too.
  must_rotate boolean not null default false,
  current_sequence int not null default 0,
  current_snapshot_id uuid,
  quota_bytes bigint not null default 1073741824,
  created_at timestamptz not null default now()
);
create index on hp.vaults (owner_principal_id, status);
create unique index vaults_one_per_subject on hp.vaults (subject_id, owner_principal_id) where status = 'active';

create table hp.vault_grants (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null references hp.vaults(vault_id) on delete cascade,
  recipient_device_id uuid not null references hp.devices(device_id),
  epoch int not null,
  -- The vault key sealed for that phone (HPKE). Null when the phone already has the key
  -- because it made it or recovered it with the words.
  wrapped_key text check (length(wrapped_key) between 40 and 1000),
  granted_by uuid references hp.devices(device_id),
  status text not null default 'active' check (status in ('active','revoked')),
  created_at timestamptz not null default now()
);
create unique index vault_grants_one_active on hp.vault_grants (vault_id, recipient_device_id) where status = 'active';
create index on hp.vault_grants (recipient_device_id, status);

create table hp.vault_objects (
  vault_id uuid not null references hp.vaults(vault_id) on delete cascade,
  object_id uuid not null,
  ciphertext_sha256 text not null check (ciphertext_sha256 ~ '^[a-f0-9]{64}$'),
  byte_length int not null check (byte_length between 1 and 10485760),
  -- 'stored' only after the service itself read the bytes and the hash matched.
  state text not null default 'expected' check (state in ('expected','stored')),
  -- Where the bytes are. New for each registration, so a late erasure of an old copy can
  -- never remove a new one.
  storage_key uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  primary key (vault_id, object_id)
);

create table hp.snapshots (
  snapshot_id uuid primary key,
  vault_id uuid not null references hp.vaults(vault_id) on delete cascade,
  sequence int not null check (sequence >= 1),
  parent_id uuid references hp.snapshots(snapshot_id) on delete set null,
  device_id uuid not null references hp.devices(device_id),
  key_epoch int not null,
  manifest_object_id uuid,
  state text not null default 'draft'
    check (state in ('draft','uploading','finalized','conflict','failed')),
  bytes bigint not null default 0,
  created_at timestamptz not null default now(),
  finalized_at timestamptz
);
create unique index snapshots_one_head on hp.snapshots (vault_id, sequence) where state = 'finalized';
create index on hp.snapshots (vault_id, state, created_at);

create table hp.snapshot_objects (
  snapshot_id uuid not null references hp.snapshots(snapshot_id) on delete cascade,
  vault_id uuid not null,
  object_id uuid not null,
  primary key (snapshot_id, object_id),
  foreign key (vault_id, object_id) references hp.vault_objects (vault_id, object_id) on delete cascade
);
create index on hp.snapshot_objects (vault_id, object_id);

-- Files to erase from storage. Rows go first, bytes follow, and the job repeats until done.
create table hp.storage_erasures (
  storage_key uuid primary key,
  requested_at timestamptz not null default now()
);

-- -------------------------------------------------------------- adulthood ----
create table hp.transitions (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null unique references hp.policy_subjects(id),
  adult_principal_id uuid references hp.principals(id),
  state text not null default 'transition_due' check (state in (
    'transition_due','key_transfer_pending','adult_independent','disputed','blocked')),
  evidence_ref text,
  updated_at timestamptz not null default now(),
  check (state not in ('key_transfer_pending','adult_independent') or
    (adult_principal_id is not null and evidence_ref is not null))
);
create index on hp.transitions (adult_principal_id);

-- Help from someone trusted: one task, a set end, and no way to read content.
create table hp.delegations (
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null references hp.principals(id),
  delegate_id uuid not null references hp.principals(id),
  scope text not null check (scope in ('application_progress')),
  resource_id uuid not null,
  state text not null default 'invited' check (state in ('invited','active','revoked')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  check (principal_id <> delegate_id),
  check (expires_at <= created_at + interval '180 days')
);
create index on hp.delegations (delegate_id, state);

-- ---------------------------------------------------------------- checks ----
create function hp.device_id() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('hp.device_id', true), '')::uuid
$$;

-- The phone that signed this request, if it is an approved phone of the acting account.
create function hp.acting_device() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := hp.actor(); d uuid := hp.device_id();
begin
  if d is null or not exists (select 1 from hp.devices x
      where x.device_id = d and x.principal_id = me and x.enrollment_state = 'active') then
    perform hp.deny('FORBIDDEN'); end if;
  return d;
end $$;

create function hp.device_signing_key(device uuid) returns text
language sql stable security definer set search_path = '' as $$
  select signing_key from hp.devices
  where device_id = device and principal_id = hp.principal_id() and enrollment_state <> 'revoked'
$$;

-- Everything a backup command needs: right account, approved phone, current key grant,
-- vault in use and, for writing, a consent that still stands.
create function hp.vault_for_device(vault uuid, writing boolean) returns hp.vaults
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); d uuid := hp.acting_device(); v hp.vaults;
begin
  select * into v from hp.vaults where vault_id = vault for update;
  if v.vault_id is null or v.owner_principal_id <> me or v.status <> 'active'
     or not exists (select 1 from hp.vault_grants g where g.vault_id = vault
        and g.recipient_device_id = d and g.status = 'active' and g.epoch = v.key_epoch) then
    perform hp.deny('FORBIDDEN'); end if;
  if exists (select 1 from hp.transitions t where t.subject_id = v.subject_id
      and t.state <> 'adult_independent') then perform hp.deny('FORBIDDEN'); end if;
  if writing and not hp.has_consent(v.subject_id, 'encrypted_backup') then
    perform hp.deny('CONSENT_REQUIRED'); end if;
  return v;
end $$;

-- --------------------------------------------------------------- enrolment ----
-- The first phone of an account with no vault is approved at once. Any later phone waits
-- until an approved phone vouches for it or it proves the recovery words.
create function hp.enroll_device(receiving_key text, proof_key text) returns hp.devices
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); d hp.devices; first_phone boolean;
begin
  perform 1 from hp.principals where id = me for update;
  if (select count(*) from hp.devices where principal_id = me and enrollment_state <> 'revoked') >= 10 then
    perform hp.deny('RATE_LIMITED'); end if;
  first_phone := not exists (select 1 from hp.vaults where owner_principal_id = me)
    and not exists (select 1 from hp.devices where principal_id = me);
  insert into hp.devices (principal_id, public_key, signing_key, enrollment_state, enrolled_at)
    values (me, receiving_key, proof_key, case when first_phone then 'active' else 'pending' end,
      case when first_phone then now() end) returning * into d;
  perform hp.audit('device.enrolled', 'device:' || d.device_id, d.enrollment_state);
  return d;
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.create_vault(vault uuid, subject uuid, recovery text) returns hp.vaults
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); d uuid := hp.acting_device(); v hp.vaults;
begin
  if not (subject = hp.own_subject() or hp.is_guardian_of(subject)) then perform hp.deny('FORBIDDEN'); end if;
  if not hp.has_consent(subject, 'encrypted_backup') then perform hp.deny('CONSENT_REQUIRED'); end if;
  insert into hp.vaults (vault_id, owner_principal_id, subject_id, recovery_key)
    values (vault, me, subject, recovery) returning * into v;
  insert into hp.vault_grants (vault_id, recipient_device_id, epoch, granted_by) values (vault, d, 1, d);
  perform hp.audit('vault.created', 'vault:' || vault);
  return v;
exception when unique_violation then perform hp.deny('CONFLICT');
  when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- An approved phone passes the vault key, sealed, to a waiting phone of the same account.
create function hp.approve_device(waiting uuid, vault uuid, sealed_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); v hp.vaults := hp.vault_for_device(vault, false);
begin
  if sealed_key is null then perform hp.deny('VALIDATION_ERROR'); end if;
  perform 1 from hp.devices where device_id = waiting and principal_id = me and enrollment_state <> 'revoked' for update;
  if not found or waiting = hp.device_id() then perform hp.deny('FORBIDDEN'); end if;
  update hp.devices set enrollment_state = 'active', enrolled_at = now()
    where device_id = waiting and enrollment_state = 'pending';
  update hp.vault_grants set status = 'revoked' where vault_id = vault and recipient_device_id = waiting and status = 'active';
  insert into hp.vault_grants (vault_id, recipient_device_id, epoch, wrapped_key, granted_by)
    values (vault, waiting, v.key_epoch, sealed_key, hp.device_id());
  perform hp.audit('device.approved', 'device:' || waiting);
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.recovery_key_of(vault uuid) returns text
language sql stable security definer set search_path = '' as $$
  select recovery_key from hp.vaults where vault_id = vault and owner_principal_id = hp.principal_id()
    and status = 'active' and hp.is_active_principal()
$$;

-- Called only after the API checked a signature made with the recovery words' key over
-- this exact phone and vault.
create function hp.recover_device(waiting uuid, vault uuid, proven_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); v hp.vaults;
begin
  select * into v from hp.vaults where vault_id = vault and owner_principal_id = me and status = 'active' for update;
  if v.vault_id is null or proven_key is distinct from v.recovery_key then perform hp.deny('FORBIDDEN'); end if;
  update hp.devices set enrollment_state = 'active', enrolled_at = coalesce(enrolled_at, now())
    where device_id = waiting and principal_id = me and enrollment_state <> 'revoked';
  if not found then perform hp.deny('FORBIDDEN'); end if;
  update hp.vault_grants set status = 'revoked' where vault_id = vault and recipient_device_id = waiting and status = 'active';
  insert into hp.vault_grants (vault_id, recipient_device_id, epoch) values (vault, waiting, v.key_epoch);
  perform hp.audit('device.recovered', 'device:' || waiting);
end $$;

-- New vault key and new words. Every other phone has to be approved again, so a key that
-- a lost phone still remembers opens nothing made after this.
create function hp.rotate_vault(vault uuid, new_epoch int, recovery text) returns hp.vaults
language plpgsql security definer set search_path = '' as $$
declare d uuid; v hp.vaults := hp.vault_for_device(vault, false);
begin
  d := hp.device_id();
  if new_epoch is distinct from v.key_epoch + 1 then perform hp.deny('CONFLICT'); end if;
  if recovery = v.recovery_key then perform hp.deny('VALIDATION_ERROR'); end if;
  update hp.vault_grants set status = 'revoked' where vault_id = vault and status = 'active';
  insert into hp.vault_grants (vault_id, recipient_device_id, epoch, granted_by) values (vault, d, new_epoch, d);
  update hp.vaults set key_epoch = new_epoch, recovery_key = recovery, must_rotate = false
    where vault_id = vault returning * into v;
  -- Drafts under the old key cannot be finished.
  update hp.snapshots set state = 'failed' where vault_id = vault and state in ('draft','uploading');
  perform hp.audit('vault.rotated', 'vault:' || vault);
  return v;
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- --------------------------------------------------------------- snapshots ----
create function hp.create_snapshot(vault uuid, snapshot uuid, expected_sequence int) returns hp.snapshots
language plpgsql security definer set search_path = '' as $$
declare v hp.vaults := hp.vault_for_device(vault, true); s hp.snapshots;
begin
  if v.must_rotate or v.current_sequence is distinct from expected_sequence then perform hp.deny('CONFLICT'); end if;
  -- An interrupted attempt by the same phone is given up. Files it already sent are kept for
  -- a while and need not be sent again.
  update hp.snapshots set state = 'failed'
    where vault_id = vault and device_id = hp.device_id() and state in ('draft','uploading');
  if (select count(*) from hp.snapshots where vault_id = vault and state in ('draft','uploading')) >= 5 then
    perform hp.deny('RATE_LIMITED'); end if;
  insert into hp.snapshots (snapshot_id, vault_id, sequence, parent_id, device_id, key_epoch)
    values (snapshot, vault, expected_sequence + 1, v.current_snapshot_id, hp.device_id(), v.key_epoch) returning * into s;
  perform hp.emit('snapshot.created', 'snapshot:' || snapshot, 'snapshot.created:' || snapshot);
  return s;
exception when unique_violation then perform hp.deny('CONFLICT');
end $$;

create function hp.draft_for_device(vault uuid, snapshot uuid) returns hp.snapshots
language plpgsql security definer set search_path = '' as $$
declare s hp.snapshots;
begin
  perform hp.vault_for_device(vault, true);
  select * into s from hp.snapshots where snapshot_id = snapshot and vault_id = vault for update;
  if s.snapshot_id is null or s.device_id <> hp.device_id() then perform hp.deny('FORBIDDEN'); end if;
  if s.state not in ('draft','uploading') then perform hp.deny('CONFLICT'); end if;
  return s;
end $$;

-- Registers objects and returns those whose bytes are still missing. An object already
-- stored is reused, and can never be replaced by different bytes under the same id.
create function hp.expect_objects(vault uuid, snapshot uuid, objects jsonb)
returns table (object_id uuid, storage_key uuid, byte_length int, ciphertext_sha256 text)
language plpgsql security definer set search_path = '' as $$
declare s hp.snapshots := hp.draft_for_device(vault, snapshot); used bigint; allowed bigint;
begin
  if jsonb_typeof(objects) <> 'array' or jsonb_array_length(objects) not between 1 and 100 then
    perform hp.deny('VALIDATION_ERROR'); end if;
  insert into hp.vault_objects (vault_id, object_id, ciphertext_sha256, byte_length)
    select vault, o.object_id, o.ciphertext_sha256, o.byte_length
    from jsonb_to_recordset(objects) o(object_id uuid, ciphertext_sha256 text, byte_length int)
    on conflict on constraint vault_objects_pkey do nothing;
  if exists (select 1 from jsonb_to_recordset(objects) o(object_id uuid, ciphertext_sha256 text, byte_length int)
      join hp.vault_objects x on x.vault_id = vault and x.object_id = o.object_id
      where x.ciphertext_sha256 <> o.ciphertext_sha256 or x.byte_length <> o.byte_length) then
    perform hp.deny('CONFLICT'); end if;
  select coalesce(sum(x.byte_length), 0) into used from hp.vault_objects x where x.vault_id = vault;
  select quota_bytes into allowed from hp.vaults where vault_id = vault;
  -- Refuses this backup and leaves every earlier one alone.
  if used > allowed then perform hp.deny('RATE_LIMITED'); end if;
  insert into hp.snapshot_objects (snapshot_id, vault_id, object_id)
    select snapshot, vault, o.object_id from jsonb_to_recordset(objects) o(object_id uuid) on conflict do nothing;
  update hp.snapshots set state = 'uploading' where snapshot_id = snapshot;
  return query select x.object_id, x.storage_key, x.byte_length, x.ciphertext_sha256 from hp.vault_objects x
    join jsonb_to_recordset(objects) o(object_id uuid) on o.object_id = x.object_id
    where x.vault_id = vault and x.state = 'expected';
exception when check_violation or invalid_text_representation or not_null_violation or numeric_value_out_of_range then
  perform hp.deny('VALIDATION_ERROR');
end $$;

-- Empty when the snapshot is already finished, so a phone that missed the answer can ask again.
create function hp.unchecked_objects(vault uuid, snapshot uuid, how_many int)
returns table (object_id uuid, storage_key uuid, byte_length int, ciphertext_sha256 text)
language plpgsql security definer set search_path = '' as $$
begin
  perform hp.vault_for_device(vault, true);
  return query select x.object_id, x.storage_key, x.byte_length, x.ciphertext_sha256 from hp.snapshot_objects so
    join hp.snapshots s on s.snapshot_id = so.snapshot_id
    join hp.vault_objects x on x.vault_id = so.vault_id and x.object_id = so.object_id
    where so.snapshot_id = snapshot and s.vault_id = vault and s.device_id = hp.device_id()
      and s.state in ('draft','uploading') and x.state = 'expected' order by x.object_id limit how_many;
end $$;

-- The API calls this after hashing the stored bytes itself.
create function hp.object_checked(vault uuid, snapshot uuid, object uuid, found_sha256 text, found_bytes int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform hp.draft_for_device(vault, snapshot);
  update hp.vault_objects x set state = 'stored' where x.vault_id = vault and x.object_id = object
    and x.ciphertext_sha256 = found_sha256 and x.byte_length = found_bytes;
  if not found then perform hp.deny('INTEGRITY_FAILURE'); end if;
end $$;

-- Compare-and-swap on the head. If another phone finished first, this one is kept as a
-- conflict: both copies stay readable and nothing is overwritten. The answer is a state,
-- not an exception, because an exception would undo keeping it.
create function hp.finalize_snapshot(vault uuid, snapshot uuid, expected_sequence int, manifest uuid) returns hp.snapshots
language plpgsql security definer set search_path = '' as $$
declare s hp.snapshots := hp.draft_for_device(vault, snapshot); v hp.vaults; total bigint;
begin
  select * into v from hp.vaults where vault_id = vault;
  if s.sequence is distinct from expected_sequence + 1 then perform hp.deny('CONFLICT'); end if;
  if not exists (select 1 from hp.snapshot_objects where snapshot_id = snapshot and object_id = manifest)
     or exists (select 1 from hp.snapshot_objects so join hp.vault_objects x
        on x.vault_id = so.vault_id and x.object_id = so.object_id
        where so.snapshot_id = snapshot and x.state <> 'stored') then
    perform hp.deny('INTEGRITY_FAILURE'); end if;
  select sum(x.byte_length) into total from hp.snapshot_objects so join hp.vault_objects x
    on x.vault_id = so.vault_id and x.object_id = so.object_id where so.snapshot_id = snapshot;
  update hp.snapshots set manifest_object_id = manifest, bytes = total, finalized_at = now(),
    state = case when v.current_sequence = expected_sequence then 'finalized' else 'conflict' end
    where snapshot_id = snapshot returning * into s;
  if s.state = 'finalized' then
    update hp.vaults set current_sequence = s.sequence, current_snapshot_id = snapshot where vault_id = vault;
    perform hp.emit('snapshot.finalized', 'snapshot:' || snapshot, 'snapshot.finalized:' || snapshot);
  end if;
  perform hp.audit('snapshot.finalized', 'snapshot:' || snapshot, s.state);
  return s;
end $$;

create function hp.readable_objects(vault uuid, snapshot uuid)
returns table (object_id uuid, storage_key uuid, byte_length int, ciphertext_sha256 text, is_manifest boolean)
language plpgsql security definer set search_path = '' as $$
begin
  perform hp.vault_for_device(vault, false);
  if not exists (select 1 from hp.snapshots where snapshot_id = snapshot and vault_id = vault
      and state in ('finalized','conflict')) then perform hp.deny('FORBIDDEN'); end if;
  perform hp.audit('snapshot.opened', 'snapshot:' || snapshot);
  return query select x.object_id, x.storage_key, x.byte_length, x.ciphertext_sha256, x.object_id = s.manifest_object_id
    from hp.snapshot_objects so join hp.vault_objects x on x.vault_id = so.vault_id and x.object_id = so.object_id
    join hp.snapshots s on s.snapshot_id = so.snapshot_id
    where so.snapshot_id = snapshot order by x.object_id;
end $$;

-- ----------------------------------------------------------- keeping tidy ----
-- Keeps the newest copies, everything from the last 30 days and unresolved conflicts of
-- that age. Unfinished uploads go after two days.
create function hp.tidy_backups() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from hp.used_proofs where seen_at < now() - interval '1 hour';
  update hp.snapshots set state = 'failed' where state in ('draft','uploading') and created_at < now() - interval '2 days';
  delete from hp.snapshots s using hp.vaults v where v.vault_id = s.vault_id
    and s.snapshot_id is distinct from v.current_snapshot_id
    and (s.state = 'failed' or (s.created_at < now() - interval '30 days'
      and s.sequence <= v.current_sequence - 3));
  with gone as (
    delete from hp.vault_objects x where not exists (select 1 from hp.snapshot_objects so
      where so.vault_id = x.vault_id and so.object_id = x.object_id)
      and x.created_at < now() - interval '1 hour'
    returning x.storage_key)
  insert into hp.storage_erasures (storage_key) select * from gone on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create function hp.next_erasures(how_many int) returns table (storage_key uuid)
language sql security definer set search_path = '' as $$
  select e.storage_key from hp.storage_erasures e order by e.requested_at limit how_many
$$;
create function hp.erased(key uuid) returns void
language sql security definer set search_path = '' as $$
  delete from hp.storage_erasures where storage_key = key
$$;

create function hp.erase_vault(vault uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into hp.storage_erasures (storage_key)
    select x.storage_key from hp.vault_objects x where x.vault_id = vault on conflict do nothing;
  insert into hp.tombstones (kind, resource_id) values ('vault', vault) on conflict do nothing;
  delete from hp.vaults where vault_id = vault;
end $$;
alter table hp.tombstones drop constraint tombstones_kind_check;
alter table hp.tombstones add constraint tombstones_kind_check check (kind in ('principal','application',
  'consent','relationship','device','org_member','staff_role','vault','delegation'));

-- --------------------------------------------------------------- adulthood ----
-- At the boundary the guardian's authority stops by itself, even if nobody has acted.
create function hp.begin_due_transitions() returns int
language plpgsql security definer set search_path = '' as $$
declare s record; n int := 0;
begin
  for s in select id from hp.policy_subjects where assurance_status = 'minor' and next_transition_at <= now()
      for update skip locked loop
    perform hp.record_age_assurance(s.id, 'unknown', null);
    insert into hp.transitions (subject_id) values (s.id) on conflict (subject_id) do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Assurance adapter: this account belongs to the young person that subject record is about.
create function hp.confirm_independent_adult(subject uuid, adult uuid, reference text) returns void
language plpgsql security definer set search_path = '' as $$
declare t hp.transitions;
begin
  if coalesce(length(reference), 0) < 8 then perform hp.deny('VALIDATION_ERROR'); end if;
  if not hp.is_assured_adult(adult) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  select * into t from hp.transitions where subject_id = subject for update;
  if t.id is null or t.state <> 'transition_due' then perform hp.deny('CONFLICT'); end if;
  if exists (select 1 from hp.relationships r where r.actor_id = adult and r.subject_id = subject) then
    -- A guardian cannot be confirmed as their own child.
    perform hp.deny('FORBIDDEN'); end if;
  update hp.transitions set state = 'key_transfer_pending', adult_principal_id = adult,
    evidence_ref = reference, updated_at = now() where id = t.id;
  perform hp.audit('transition.confirmed', 'transition:' || t.id);
end $$;

-- The guardian's phone seals the vault key for the young person's phone. Nothing changes
-- hands yet, and the only possible recipient is the confirmed account.
create function hp.offer_vault_transfer(vault uuid, recipient_device uuid, sealed_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); d uuid := hp.acting_device(); v hp.vaults; t hp.transitions;
begin
  select * into v from hp.vaults where vault_id = vault for update;
  select * into t from hp.transitions where subject_id = v.subject_id;
  if v.vault_id is null or v.owner_principal_id <> me or t.state is distinct from 'key_transfer_pending'
     or not exists (select 1 from hp.vault_grants g where g.vault_id = vault and g.recipient_device_id = d
        and g.status = 'active' and g.epoch = v.key_epoch)
     or not exists (select 1 from hp.devices x where x.device_id = recipient_device
        and x.principal_id = t.adult_principal_id and x.enrollment_state = 'active') then
    perform hp.deny('FORBIDDEN'); end if;
  if sealed_key is null then perform hp.deny('VALIDATION_ERROR'); end if;
  update hp.vault_grants set status = 'revoked' where vault_id = vault and recipient_device_id = recipient_device and status = 'active';
  insert into hp.vault_grants (vault_id, recipient_device_id, epoch, wrapped_key, granted_by)
    values (vault, recipient_device, v.key_epoch, sealed_key, d);
  perform hp.audit('transfer.offered', 'vault:' || vault);
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- The young person takes over. The guardian's phones lose access in the same step, and new
-- keys are required before the next backup.
create function hp.accept_vault_transfer(vault uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); d uuid := hp.acting_device(); v hp.vaults; t hp.transitions;
begin
  select * into v from hp.vaults where vault_id = vault for update;
  select * into t from hp.transitions where subject_id = v.subject_id for update;
  if v.vault_id is null or t.state is distinct from 'key_transfer_pending' or t.adult_principal_id <> me
     or not exists (select 1 from hp.vault_grants g where g.vault_id = vault and g.recipient_device_id = d
        and g.status = 'active' and g.epoch = v.key_epoch) then perform hp.deny('FORBIDDEN'); end if;
  if not hp.has_consent(hp.own_subject(), 'encrypted_backup') then perform hp.deny('CONSENT_REQUIRED'); end if;
  update hp.vault_grants g set status = 'revoked' from hp.devices x
    where x.device_id = g.recipient_device_id and g.vault_id = vault and x.principal_id <> me and g.status = 'active';
  update hp.vaults set owner_principal_id = me, subject_id = hp.own_subject(), must_rotate = true where vault_id = vault;
  update hp.snapshots set state = 'failed' where vault_id = vault and state in ('draft','uploading');
  update hp.relationships set state = 'revoked' where subject_id = t.subject_id and state <> 'revoked';
  update hp.transitions set state = 'adult_independent', updated_at = now() where id = t.id;
  perform hp.audit('transfer.accepted', 'vault:' || vault);
exception when unique_violation then perform hp.deny('CONFLICT');
end $$;

-- Either person can stop a transfer. Offered keys are withdrawn; only the assurance
-- process can move it on again.
create function hp.dispute_transition(subject uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); t hp.transitions;
begin
  select * into t from hp.transitions where subject_id = subject for update;
  if t.id is null or t.state = 'adult_independent' or not (t.adult_principal_id is not distinct from me
      or exists (select 1 from hp.vaults v where v.subject_id = subject and v.owner_principal_id = me)
      or exists (select 1 from hp.relationships r where r.subject_id = subject and r.actor_id = me)) then
    perform hp.deny('FORBIDDEN'); end if;
  update hp.transitions set state = 'disputed', updated_at = now() where id = t.id;
  update hp.vault_grants g set status = 'revoked' from hp.vaults v, hp.devices x
    where v.vault_id = g.vault_id and v.subject_id = subject and x.device_id = g.recipient_device_id
      and x.principal_id <> v.owner_principal_id and g.status = 'active';
  perform hp.audit('transition.disputed', 'transition:' || t.id);
end $$;

create function hp.settle_transition(subject uuid, outcome text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if outcome not in ('transition_due','blocked') then perform hp.deny('VALIDATION_ERROR'); end if;
  update hp.transitions set state = outcome, updated_at = now(),
    adult_principal_id = case when outcome = 'transition_due' then null else adult_principal_id end
    where subject_id = subject and state in ('disputed','blocked');
  if not found then perform hp.deny('CONFLICT'); end if;
  perform hp.audit('transition.settled', 'subject:' || subject, outcome);
end $$;

-- -------------------------------------------------------------- delegation ----
create function hp.invite_delegate(who uuid, wanted text, resource uuid, days int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); made uuid;
begin
  if days not between 1 and 180 then perform hp.deny('VALIDATION_ERROR'); end if;
  if not hp.is_assured_adult(me) then perform hp.deny('ASSURANCE_REQUIRED'); end if;
  if not exists (select 1 from hp.applications a where a.id = resource and a.applicant_ref = hp.own_subject()) then
    perform hp.deny('FORBIDDEN'); end if;
  -- The same answer whether or not that account exists.
  if not hp.is_assured_adult(who) or who = me then perform hp.deny('VALIDATION_ERROR'); end if;
  insert into hp.delegations (principal_id, delegate_id, scope, resource_id, expires_at)
    values (me, who, wanted, resource, now() + make_interval(days => days)) returning id into made;
  perform hp.audit('delegation.invited', 'delegation:' || made);
  return made;
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create function hp.answer_delegation(which uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); g hp.delegations;
begin
  select * into g from hp.delegations where id = which for update;
  if g.id is null or me not in (g.principal_id, g.delegate_id) then perform hp.deny('FORBIDDEN'); end if;
  if accept then
    if me <> g.delegate_id or g.state <> 'invited' or g.expires_at <= now() then perform hp.deny('CONFLICT'); end if;
    update hp.delegations set state = 'active' where id = which;
  else update hp.delegations set state = 'revoked' where id = which;
  end if;
  perform hp.audit('delegation.answered', 'delegation:' || which, case when accept then 'accepted' else 'ended' end);
end $$;

-- Where an application has got to. Not the answers, and not who else applied.
create function hp.delegated_progress() returns table (delegation_id uuid, application_state text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select g.id, a.state, g.expires_at from hp.delegations g
  join hp.applications a on a.id = g.resource_id
  join hp.principals p on p.id = g.principal_id and p.account_status = 'active'
  where g.delegate_id = hp.principal_id() and hp.is_active_principal()
    and g.state = 'active' and g.expires_at > now() and g.scope = 'application_progress'
$$;

create trigger remember_end after update on hp.delegations for each row execute function hp.remember_end();

-- ------------------------------------------- additions to earlier functions ----
create or replace function hp.remember_end() returns trigger language plpgsql security definer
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
    when 'delegations' then
      if new.state = 'revoked' then
        insert into hp.tombstones (kind, resource_id) values ('delegation', new.id) on conflict do nothing; end if;
  end case;
  return null;
end $$;

-- A revoked phone also loses its key grants.
create function hp.on_device_revoked() returns trigger language plpgsql security definer
set search_path = '' as $$
begin
  if new.enrollment_state = 'revoked' and old.enrollment_state <> 'revoked' then
    update hp.vault_grants set status = 'revoked' where recipient_device_id = new.device_id and status = 'active';
    update hp.snapshots set state = 'failed' where device_id = new.device_id and state in ('draft','uploading');
  end if;
  return null;
end $$;
create trigger device_revoked after update of enrollment_state on hp.devices
  for each row execute function hp.on_device_revoked();

-- Deleting an account also erases the vaults it is in charge of. This runs as part of the
-- same change that closes the account.
create function hp.on_account_deleted() returns trigger language plpgsql security definer
set search_path = '' as $$
declare v record;
begin
  if new.account_status = 'deleted' and old.account_status <> 'deleted' then
    for v in select vault_id from hp.vaults where owner_principal_id = new.id loop
      perform hp.erase_vault(v.vault_id); end loop;
    update hp.delegations set state = 'revoked'
      where new.id in (principal_id, delegate_id) and state <> 'revoked';
  end if;
  return null;
end $$;
create trigger account_deleted after update of account_status on hp.principals
  for each row execute function hp.on_account_deleted();

create or replace function hp.request_deletion(what text, resource uuid) returns hp.deletion_jobs
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); job hp.deletion_jobs;
begin
  if what = 'account' then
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
  else return 'failed';
  end if;
  update hp.deletion_jobs set status = 'completed', completed_at = now(), hold_reason = null
    where request_id = job_id;
  perform hp.audit('deletion.completed', 'deletion:' || job_id);
  perform hp.emit('deletion.completed', 'deletion:' || job_id, 'deletion.completed:' || job_id);
  return 'completed';
end $$;

-- The sign-in is not removed while the job would be held.
create or replace function hp.deletion_sign_in(job_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select p.auth_user_id from hp.deletion_jobs j join hp.principals p on p.id = j.resource_id
  where j.request_id = job_id and j.class = 'account' and j.status <> 'completed'
    and hp.on_hold('principal:' || j.actor_id) is null and hp.on_hold('account:' || j.resource_id) is null
    and not exists (select 1 from hp.vaults v join hp.transitions t on t.subject_id = v.subject_id
      where v.owner_principal_id = p.id and t.state <> 'adult_independent')
$$;

-- A held account deletion continues once the transfer it waited for is settled.
create function hp.on_transition_settled() returns trigger language plpgsql security definer
set search_path = '' as $$
declare j record;
begin
  if new.state in ('adult_independent') and old.state <> new.state then
    for j in update hp.deletion_jobs set status = 'accepted', hold_reason = null
        where status = 'held' and hold_reason = 'transfer_open' returning request_id loop
      perform hp.emit('deletion.requested', 'deletion:' || j.request_id,
        'deletion.requested:' || new.id || ':' || j.request_id);
    end loop;
  end if;
  return null;
end $$;
create trigger transition_settled after update of state on hp.transitions
  for each row execute function hp.on_transition_settled();

create or replace function hp.reapply_tombstones() returns int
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
      when 'vault' then
        if exists (select 1 from hp.vaults where vault_id = t.resource_id) then
          perform hp.erase_vault(t.resource_id); hit := 1; end if;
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
      when 'delegation' then
        update hp.delegations set state = 'revoked'
          where id = t.resource_id and state <> 'revoked'; get diagnostics hit = row_count;
    end case;
    n := n + hit;
  end loop;
  perform hp.audit('restore.tombstones_applied', 'count:' || n);
  return n;
end $$;

-- ------------------------------------------------- row-level security ----
alter table hp.used_proofs enable row level security;
alter table hp.vaults enable row level security;
alter table hp.vault_grants enable row level security;
alter table hp.vault_objects enable row level security;
alter table hp.snapshots enable row level security;
alter table hp.snapshot_objects enable row level security;
alter table hp.storage_erasures enable row level security;
alter table hp.transitions enable row level security;
alter table hp.delegations enable row level security;

grant select (public_key) on hp.devices to hp_user;
grant select (vault_id, owner_principal_id, subject_id, status, key_epoch, must_rotate, current_sequence,
  current_snapshot_id, quota_bytes, created_at) on hp.vaults to hp_user;
create policy own_vaults on hp.vaults for select to hp_user
  using (owner_principal_id = hp.principal_id() and hp.is_active_principal());

-- A sealed key is handed only to the phone it was sealed for.
create function hp.is_acting_device(d uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select d = hp.device_id() and exists (select 1 from hp.devices x
    where x.device_id = d and x.principal_id = hp.principal_id() and x.enrollment_state = 'active')
$$;
grant select (id, vault_id, recipient_device_id, epoch, wrapped_key, status) on hp.vault_grants to hp_user;
create policy own_grant on hp.vault_grants for select to hp_user
  using (status = 'active' and hp.is_active_principal() and hp.is_acting_device(recipient_device_id));

grant select (snapshot_id, vault_id, sequence, parent_id, key_epoch, state, bytes, created_at, finalized_at)
  on hp.snapshots to hp_user;
create policy own_snapshots on hp.snapshots for select to hp_user
  using (exists (select 1 from hp.vaults v where v.vault_id = snapshots.vault_id)
    and exists (select 1 from hp.vault_grants g where g.vault_id = snapshots.vault_id));

grant select (id, subject_id, state, updated_at) on hp.transitions to hp_user;
create policy own_transition on hp.transitions for select to hp_user
  using (hp.is_active_principal() and (adult_principal_id = hp.principal_id()
    or exists (select 1 from hp.vaults v where v.subject_id = transitions.subject_id)
    or exists (select 1 from hp.relationships r where r.subject_id = transitions.subject_id)));

grant select on hp.delegations to hp_user;
create policy involved_delegation on hp.delegations for select to hp_user
  using (hp.is_active_principal() and hp.principal_id() in (principal_id, delegate_id));

-- PostgreSQL lets everyone run a new function unless told otherwise.
revoke execute on all functions in schema hp from public;
grant execute on function hp.use_proof(text) to hp_public;
grant execute on function hp.device_id(), hp.acting_device(), hp.is_acting_device(uuid), hp.device_signing_key(uuid),
  hp.enroll_device(text, text), hp.create_vault(uuid, uuid, text), hp.approve_device(uuid, uuid, text),
  hp.recovery_key_of(uuid), hp.recover_device(uuid, uuid, text), hp.rotate_vault(uuid, int, text),
  hp.create_snapshot(uuid, uuid, int), hp.expect_objects(uuid, uuid, jsonb), hp.unchecked_objects(uuid, uuid, int),
  hp.object_checked(uuid, uuid, uuid, text, int), hp.finalize_snapshot(uuid, uuid, int, uuid),
  hp.readable_objects(uuid, uuid), hp.offer_vault_transfer(uuid, uuid, text), hp.accept_vault_transfer(uuid),
  hp.dispute_transition(uuid), hp.invite_delegate(uuid, text, uuid, int), hp.answer_delegation(uuid, boolean),
  hp.delegated_progress() to hp_user;
grant execute on function hp.confirm_independent_adult(uuid, uuid, text), hp.settle_transition(uuid, text) to hp_assurance;
grant execute on function hp.tidy_backups(), hp.next_erasures(int), hp.erased(uuid), hp.begin_due_transitions() to hp_worker;
