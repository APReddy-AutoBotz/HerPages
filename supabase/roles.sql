-- The database roles, for restoring into a new project. A backup never carries roles.
-- The migrations make the same ones; restore.test.ts fails if the two lists part.
-- The two logins get their passwords afterwards, outside version control.
do $$
declare r text;
begin
  foreach r in array array['hp_public','hp_user','hp_worker','hp_assurance','hp_operator','hp_billing','hp_api_login','hp_worker_login'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin noinherit nobypassrls', r);
    end if;
  end loop;
end $$;
grant hp_public, hp_user to hp_api_login;
grant hp_worker to hp_worker_login;
