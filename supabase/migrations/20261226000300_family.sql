-- What the two phones need for a daughter's Pages and for handing them over at 18.

-- An agreement for a child has to repeat the check on file, so the guardian can read it.
create function hp.guardian_evidence(rel uuid) returns text
language sql stable security definer set search_path = '' as $$
  select r.evidence_ref from hp.relationships r
  where r.id = rel and r.actor_id = hp.principal_id() and r.state = 'active' and hp.is_active_principal()
$$;

-- The young adult learns which backup is hers only while it is being handed to her.
create function hp.vault_to_take_over(transition uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select v.vault_id from hp.transitions t join hp.vaults v on v.subject_id = t.subject_id and v.status = 'active'
  where t.id = transition and t.state = 'key_transfer_pending' and t.adult_principal_id = hp.principal_id()
    and hp.is_active_principal()
  order by v.created_at limit 1
$$;

-- Her phone holds the sealed key already, so it may read the backup before she takes over.
-- She opens everything first and takes over last: an interruption in between loses nothing.
create function hp.is_offered_vault(vault uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select hp.is_active_principal() and exists (
    select 1 from hp.transitions t join hp.vaults v on v.subject_id = t.subject_id and v.status = 'active'
      join hp.vault_grants g on g.vault_id = v.vault_id and g.status = 'active' and g.epoch = v.key_epoch
    where v.vault_id = vault and t.state = 'key_transfer_pending' and t.adult_principal_id = hp.principal_id()
      and g.recipient_device_id = hp.device_id() and hp.is_acting_device(g.recipient_device_id))
$$;
create policy offered_snapshots on hp.snapshots for select to hp_user using (hp.is_offered_vault(vault_id));

create or replace function hp.readable_objects(vault uuid, snapshot uuid)
returns table (object_id uuid, storage_key uuid, byte_length int, ciphertext_sha256 text, is_manifest boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if not hp.is_offered_vault(vault) then perform hp.vault_for_device(vault, false); end if;
  if not exists (select 1 from hp.snapshots where snapshot_id = snapshot and vault_id = vault
      and state in ('finalized','conflict')) then perform hp.deny('FORBIDDEN'); end if;
  perform hp.audit('snapshot.opened', 'snapshot:' || snapshot);
  return query select x.object_id, x.storage_key, x.byte_length, x.ciphertext_sha256, x.object_id = s.manifest_object_id
    from hp.snapshot_objects so join hp.vault_objects x on x.vault_id = so.vault_id and x.object_id = so.object_id
    join hp.snapshots s on s.snapshot_id = so.snapshot_id
    where so.snapshot_id = snapshot order by x.object_id;
end $$;

revoke execute on all functions in schema hp from public;
grant execute on function hp.guardian_evidence(uuid), hp.vault_to_take_over(uuid), hp.is_offered_vault(uuid) to hp_user;
