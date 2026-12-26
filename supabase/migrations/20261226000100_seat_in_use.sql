-- The phone needs two more facts: which paid seat she uses, so that she can give it up, and
-- whether a seat she pays for was already offered. Who uses a seat still stays unsaid.
create or replace function hp.my_plan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := hp.actor(); p hp.plans := hp.plan_of(me); e hp.entitlements;
begin
  select * into e from hp.entitlements x where x.holder_id = me and x.ended_at is null and x.grace_until > now();
  return jsonb_build_object('plan', p.code, 'backup_bytes', p.backup_bytes, 'assistance_per_month', p.assistance_per_month,
    'assistance_used', hp.assistance_used(me), 'paid_until', e.paid_until, 'grace_until', case when e.paid_until < now() then e.grace_until end,
    'seat_id', case when e.plan = 'family_seat' then e.id end,
    'always_included', jsonb_build_array('private_pages', 'encrypted_copy', 'export', 'deletion', 'official_help'),
    'offers', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'plan', x.plan)) from hp.entitlements x
      where x.offered_to = me and x.ended_at is null), '[]'),
    'paid_by_you', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'plan', x.plan, 'in_use', x.holder_id is not null,
        'offered', x.offered_to is not null, 'paid_until', x.paid_until) order by x.created_at, x.id)
      from hp.entitlements x where x.payer_id = me and x.ended_at is null), '[]'));
end $$;

revoke execute on all functions in schema hp from public;
