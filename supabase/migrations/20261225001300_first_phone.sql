-- The first phone of an account is trusted at once, because there is nothing yet that it
-- could reach. That stays true as long as the account has no backup and no trusted phone.
-- Before this, somebody whose only phone was removed, or who had turned backup off, could
-- never turn it on again: every new phone waited for an approval nobody could give.
create or replace function hp.enroll_device(receiving_key text, proof_key text) returns hp.devices
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); d hp.devices; first_phone boolean;
begin
  perform 1 from hp.principals where id = me for update;
  if (select count(*) from hp.devices where principal_id = me and enrollment_state <> 'revoked') >= 10 then
    perform hp.deny('RATE_LIMITED'); end if;
  first_phone := not exists (select 1 from hp.vaults where owner_principal_id = me and status = 'active')
    and not exists (select 1 from hp.devices where principal_id = me and enrollment_state = 'active');
  insert into hp.devices (principal_id, public_key, signing_key, enrollment_state, enrolled_at)
    values (me, receiving_key, proof_key, case when first_phone then 'active' else 'pending' end,
      case when first_phone then now() end) returning * into d;
  perform hp.audit('device.enrolled', 'device:' || d.device_id, d.enrollment_state);
  return d;
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- A backup that is turned on again after being turned off must survive a restore as well.
create function hp.on_vault_made() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from hp.tombstones where kind = 'vault' and resource_id = new.vault_id;
  return null;
end $$;
create trigger vault_made after insert on hp.vaults for each row execute function hp.on_vault_made();

-- Recovery words can be replaced on the phone at any time, also before backup is turned on
-- or several times without a connection. The key number therefore starts where the phone
-- is and may jump. Counting strictly one by one shut the new words out for good.
drop function hp.create_vault(uuid, uuid, text);
create function hp.create_vault(vault uuid, subject uuid, recovery text, epoch int) returns hp.vaults
language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); d uuid := hp.acting_device(); v hp.vaults;
begin
  if not (subject = hp.own_subject() or hp.is_guardian_of(subject)) then perform hp.deny('FORBIDDEN'); end if;
  if not hp.has_consent(subject, 'encrypted_backup') then perform hp.deny('CONSENT_REQUIRED'); end if;
  insert into hp.vaults (vault_id, owner_principal_id, subject_id, recovery_key, key_epoch)
    values (vault, me, subject, recovery, epoch) returning * into v;
  insert into hp.vault_grants (vault_id, recipient_device_id, epoch, granted_by) values (vault, d, epoch, d);
  perform hp.audit('vault.created', 'vault:' || vault);
  return v;
exception when unique_violation then perform hp.deny('CONFLICT');
  when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

create or replace function hp.rotate_vault(vault uuid, new_epoch int, recovery text) returns hp.vaults
language plpgsql security definer set search_path = '' as $$
declare d uuid; v hp.vaults := hp.vault_for_device(vault, false);
begin
  d := hp.device_id();
  if new_epoch is null or new_epoch <= v.key_epoch then perform hp.deny('CONFLICT'); end if;
  if new_epoch > v.key_epoch + 1000 or recovery = v.recovery_key then perform hp.deny('VALIDATION_ERROR'); end if;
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

-- An agreement has to repeat the check on file, so a person can read her own.
create function hp.own_assurance() returns text
language sql stable security definer set search_path = '' as $$
  select s.assurance_reference from hp.policy_subjects s where s.principal_id = hp.principal_id()
$$;

revoke execute on all functions in schema hp from public;
grant execute on function hp.enroll_device(text, text), hp.create_vault(uuid, uuid, text, int),
  hp.rotate_vault(uuid, int, text), hp.own_assurance() to hp_user;
