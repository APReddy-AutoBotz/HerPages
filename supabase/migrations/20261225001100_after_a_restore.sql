-- What people ended in circles, mentoring, check-ins and plans stays ended after a backup
-- of the service is restored, in the same way as accounts and consents.
alter table hp.tombstones drop constraint tombstones_kind_check;
alter table hp.tombstones add constraint tombstones_kind_check check (kind in ('principal','application',
  'consent','relationship','device','org_member','staff_role','vault','delegation',
  'post_withdrawn','post_removed','membership_ended','membership_removed','circle_closed','block','suspension',
  'mentor','mentorship','safety_contact','entitlement','account_lock'));
-- Only for a suspension: when it is over.
alter table hp.tombstones add column until timestamptz;
-- A suspension can be newer than the case that led to it, after a restore.
alter table hp.community_suspensions alter column case_id drop not null;

create function hp.remember_connected_end() returns trigger language plpgsql security definer set search_path = '' as $$
declare what text; which uuid; other uuid := '00000000-0000-0000-0000-000000000000'; over timestamptz; undo text[] := '{}';
begin
  case tg_table_name
    when 'posts' then which := new.id;
      -- An appeal can bring a removed post back.
      if new.state = 'withdrawn' then what := 'post_withdrawn'; undo := array['post_removed'];
      elsif new.state = 'removed' then what := 'post_removed';
      else undo := array['post_removed']; end if;
    when 'group_members' then which := new.id;
      if new.state = 'left' then what := 'membership_ended'; undo := array['membership_removed'];
      elsif new.state = 'removed' then what := 'membership_removed';
      else undo := array['membership_ended','membership_removed']; end if;
    when 'groups' then which := new.id;
      if new.state = 'closed' then what := 'circle_closed'; end if;
    when 'blocks' then
      if tg_op = 'DELETE' then
        delete from hp.tombstones where kind = 'block' and resource_id = old.blocker_id and other_id = old.blocked_id;
        return null;
      end if;
      what := 'block'; which := new.blocker_id; other := new.blocked_id;
    when 'community_suspensions' then which := new.principal_id;
      if new.case_id is null then return null; end if;
      other := new.case_id; over := new.until;
      if new.lifted_at is null then what := 'suspension'; else undo := array['suspension']; end if;
    when 'mentors' then which := new.id;
      -- The same person can offer again later.
      if new.state = 'ended' then what := 'mentor'; else undo := array['mentor']; end if;
    when 'mentorships' then which := new.id;
      if new.state = 'ended' then what := 'mentorship'; end if;
    when 'safety_contacts' then which := new.id;
      if new.state = 'ended' then what := 'safety_contact'; end if;
    when 'entitlements' then which := new.id;
      if new.ended_at is not null then what := 'entitlement'; end if;
  end case;
  delete from hp.tombstones where kind = any(undo) and resource_id = which and other_id = other;
  if what is not null then
    insert into hp.tombstones (kind, resource_id, other_id, until) values (what, which, other, over) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger remember_end after update of state on hp.posts for each row execute function hp.remember_connected_end();
create trigger remember_end after update of state on hp.group_members for each row execute function hp.remember_connected_end();
create trigger remember_end after update of state on hp.groups for each row execute function hp.remember_connected_end();
create trigger remember_end after insert or delete on hp.blocks for each row execute function hp.remember_connected_end();
create trigger remember_end after insert or update on hp.community_suspensions for each row execute function hp.remember_connected_end();
create trigger remember_end after update of state on hp.mentors for each row execute function hp.remember_connected_end();
create trigger remember_end after update of state on hp.mentorships for each row execute function hp.remember_connected_end();
create trigger remember_end after update of state on hp.safety_contacts for each row execute function hp.remember_connected_end();
create trigger remember_end after update of ended_at on hp.entitlements for each row execute function hp.remember_connected_end();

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
      when 'account_lock' then
        update hp.principals set account_status = 'suspended'
          where id = t.resource_id and account_status = 'active'; get diagnostics hit = row_count;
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
      when 'post_withdrawn' then
        update hp.posts set state = 'withdrawn', body = null
          where id = t.resource_id and state <> 'withdrawn'; get diagnostics hit = row_count;
      when 'post_removed' then
        update hp.posts set state = 'removed'
          where id = t.resource_id and state in ('visible','held'); get diagnostics hit = row_count;
      when 'membership_ended' then
        update hp.group_members set state = 'left'
          where id = t.resource_id and state = 'active'; get diagnostics hit = row_count;
      when 'membership_removed' then
        update hp.group_members set state = 'removed'
          where id = t.resource_id and state <> 'removed'; get diagnostics hit = row_count;
      when 'circle_closed' then
        update hp.groups set state = 'closed'
          where id = t.resource_id and state <> 'closed'; get diagnostics hit = row_count;
      when 'block' then
        insert into hp.blocks (blocker_id, blocked_id, member_id)
          select t.resource_id, t.other_id, m.id from hp.group_members m join hp.principals p on p.id = t.resource_id
          where m.principal_id = t.other_id order by m.joined_at limit 1
          on conflict do nothing; get diagnostics hit = row_count;
      when 'suspension' then
        insert into hp.community_suspensions (principal_id, case_id, until)
          select t.resource_id, (select c.id from hp.moderation_cases c where c.id = t.other_id), t.until
          where t.until > now() and exists (select 1 from hp.principals p where p.id = t.resource_id)
            and not exists (select 1 from hp.community_suspensions s where s.principal_id = t.resource_id and s.until >= t.until and s.lifted_at is null);
        get diagnostics hit = row_count;
      when 'mentor' then
        update hp.mentors set state = 'ended'
          where id = t.resource_id and state <> 'ended'; get diagnostics hit = row_count;
      when 'mentorship' then
        update hp.mentorships set state = 'ended'
          where id = t.resource_id and state in ('requested','active'); get diagnostics hit = row_count;
      when 'safety_contact' then
        update hp.safety_contacts set state = 'ended'
          where id = t.resource_id and state <> 'ended'; get diagnostics hit = row_count;
      when 'entitlement' then
        update hp.entitlements set ended_at = t.ended_at
          where id = t.resource_id and ended_at is null; get diagnostics hit = row_count;
    end case;
    n := n + hit;
  end loop;
  -- A check-in from the time of the backup is long over. Left alone it would alarm people.
  delete from hp.session_notes;
  update hp.safety_sessions set state = 'expired', closed_at = now()
    where state in ('active','awaiting_response','contacts_alerted');
  perform hp.audit('restore.tombstones_applied', 'count:' || n);
  return n;
end $$;

-- For a stolen account or a stolen signing key. A locked account is refused at the next
-- request, even with a valid sign-in. Nothing is deleted, and the phone's private Pages
-- keep working because they never needed the service.
create function hp.lock_account(who uuid, why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(why, '') !~ '^[a-z_]{3,40}$' then perform hp.deny('VALIDATION_ERROR'); end if;
  update hp.principals set account_status = 'suspended', tokens_valid_after = now() where id = who and account_status = 'active';
  if not found then perform hp.deny('CONFLICT'); end if;
  insert into hp.tombstones (kind, resource_id) values ('account_lock', who) on conflict do nothing;
  perform hp.audit('account.locked', 'principal:' || who, why);
end $$;
create function hp.unlock_account(who uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update hp.principals set account_status = 'active', tokens_valid_after = now() where id = who and account_status = 'suspended';
  if not found then perform hp.deny('CONFLICT'); end if;
  delete from hp.tombstones where kind = 'account_lock' and resource_id = who;
  perform hp.audit('account.unlocked', 'principal:' || who);
end $$;
create function hp.sign_everyone_out() returns int
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update hp.principals set tokens_valid_after = now() where account_status = 'active';
  get diagnostics n = row_count;
  perform hp.audit('session.revoked_everyone', 'count:' || n);
  return n;
end $$;

revoke execute on all functions in schema hp from public;
grant execute on function hp.reapply_tombstones(), hp.lock_account(uuid, text), hp.unlock_account(uuid), hp.sign_everyone_out() to hp_operator;
