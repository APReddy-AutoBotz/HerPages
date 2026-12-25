-- Reports about listings, and rechecking one that is still right. FR-029, FR-031.

-- A report is a reason and a time. Not who sent it, and no free text that could name someone.
create table hp.listing_reports (
  id bigint generated always as identity primary key,
  opportunity_id uuid not null references hp.opportunities(id) on delete cascade,
  reason text not null check (reason in
    ('wrong_information','expired','suspicious_fee','unsafe_request','other')),
  created_at timestamptz not null default now()
);
create index on hp.listing_reports (opportunity_id, created_at);
alter table hp.listing_reports enable row level security;

create function hp.report_listing(listing uuid, why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from hp.opportunities where id = listing and status = 'published') then
    perform hp.deny('FORBIDDEN'); end if;
  insert into hp.listing_reports (opportunity_id, reason) values (listing, why);
exception when check_violation then perform hp.deny('VALIDATION_ERROR');
end $$;

-- Reports nobody has answered: those since an editor last decided something.
create function hp.open_reports(listing uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(reason, n), '{}'::jsonb) from (
    select r.reason, count(*) as n from hp.listing_reports r
    where r.opportunity_id = listing and hp.is_staff('editor') and r.created_at > coalesce(
      (select max(v.decided_at) from hp.opportunity_reviews v where v.opportunity_id = listing), '-infinity')
    group by r.reason) x
$$;

-- People press these links. A public site has a name with a dot in it: not a bare number,
-- a machine on somebody's own network, or a side door on another port. The phone app
-- refuses to open such addresses as well (handoffFor in packages/catalog).
alter table hp.opportunities
  add constraint opportunities_source_host check (source_url ~* '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])(/\S*)?$'),
  add constraint opportunities_application_host check (application_url ~* '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])(/\S*)?$');

alter table hp.opportunity_reviews drop constraint opportunity_reviews_decision_check;
alter table hp.opportunity_reviews add constraint opportunity_reviews_decision_check
  check (decision in ('published','changes_requested','suspended','archived','rechecked'));

-- A published listing was looked at again and is still right. The same four-eyes rule holds.
create function hp.recheck_opportunity(listing uuid, expected_revision int, why text, review_in_days int default 30)
returns hp.opportunities language plpgsql security definer set search_path = '' as $$
declare me uuid := hp.actor(); o hp.opportunities;
begin
  if not hp.is_staff('editor') then perform hp.deny('FORBIDDEN'); end if;
  if length(btrim(coalesce(why, ''))) < 3 or review_in_days not between 1 and 180 then
    perform hp.deny('VALIDATION_ERROR'); end if;
  select * into o from hp.opportunities where id = listing for update;
  if o.id is null or exists (select 1 from hp.opportunity_revisions r where r.opportunity_id = o.id and r.author_id = me)
     or exists (select 1 from hp.org_memberships m where m.org_id = o.org_id and m.principal_id = me) then
    perform hp.deny('FORBIDDEN'); end if;
  if o.revision is distinct from expected_revision or o.status <> 'published'
     or (o.deadline is not null and o.deadline <= now()) then perform hp.deny('CONFLICT'); end if;
  update hp.opportunities set verified_at = now(), updated_at = now(),
    next_review_at = least(now() + make_interval(days => review_in_days), coalesce(o.deadline, 'infinity'::timestamptz))
    where id = listing returning * into o;
  insert into hp.opportunity_reviews (opportunity_id, revision, reviewer_id, decision, reason)
    values (o.id, o.revision, me, 'rechecked', btrim(why));
  perform hp.audit('opportunity.decided', 'opportunity:' || o.id, 'rechecked');
  return o;
end $$;

revoke execute on all functions in schema hp from public;
grant execute on function hp.report_listing(uuid, text) to hp_public;
grant execute on function hp.open_reports(uuid), hp.recheck_opportunity(uuid, int, text, int) to hp_user;
