-- The young adult's own phone can tell a handover to her from one she gives, also after it was stopped.
create function hp.is_taking_over(transition uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select hp.is_active_principal() and exists (
    select 1 from hp.transitions t where t.id = transition and t.adult_principal_id = hp.principal_id())
$$;

revoke execute on all functions in schema hp from public;
grant execute on function hp.is_taking_over(uuid) to hp_user;
