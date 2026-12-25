-- For the person on duty: how the service is doing, in counts, and the power to stop a
-- feature that is causing harm. There is no way here to read a record, to start or restart
-- anything, or to give anyone access.
alter table hp.staff_roles drop constraint staff_roles_role_check;
alter table hp.staff_roles add constraint staff_roles_role_check check (role in ('editor','org_verifier','moderator','privacy','operations'));

create function hp.operations_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare month_start timestamptz := date_trunc('month', now());
begin
  if not hp.is_staff('operations') then perform hp.deny('FORBIDDEN'); end if;
  perform hp.audit('operations.viewed', 'operations');
  return jsonb_build_object(
    'queue', hp.queue_health(),
    'safety_checked_at', (select looked_at from hp.safety_watch),
    'safety_running', (select count(*) from hp.safety_sessions where state in ('active','awaiting_response','contacts_alerted') and ends_at > now()),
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

-- Stopping needs no second person, because it takes nothing away for good. Starting again
-- is done by the owner, outside this console.
create function hp.stop_for_safety(what text, why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not hp.is_staff('operations') then perform hp.deny('FORBIDDEN'); end if;
  if why !~ '^[a-z_]{3,40}$' then perform hp.deny('VALIDATION_ERROR'); end if;
  case what
    when 'circles' then
      update hp.moderation_cover set ends_at = now() where starts_at < now() and ends_at > now();
      delete from hp.moderation_cover where starts_at >= now();
    when 'assistance' then update hp.assistance_budget set monthly_micros = 0;
    else perform hp.deny('VALIDATION_ERROR');
  end case;
  perform hp.audit('operations.stopped', 'feature:' || what, why);
end $$;

revoke execute on all functions in schema hp from public;
grant execute on function hp.operations_overview(), hp.stop_for_safety(text, text) to hp_user;
