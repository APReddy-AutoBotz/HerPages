# HerPages service database

Plain PostgreSQL migrations that a Supabase project can apply unchanged. No project is connected, nothing is deployed, and private Pages have no table here.

## How it is protected

- Everything is in schema `hp`. Do **not** add `hp` to the project's exposed schemas; the phone and the website talk to the HerPages API, never to the database.
- Row-level security is on for every table. The API can read what the signed-in person may see and cannot write to any table directly. Every change goes through a function that checks authority again and writes its audit line and event in the same transaction.
- Two logins, `hp_api_login` and `hp_worker_login`, own nothing and must choose a narrower role for each transaction.
- `hp_assurance` (records an age or guardian check) and `hp_operator` (staff roles, legal holds, restores) are not reachable from the API.

## Setting up a project

This needs the owner's go-ahead and a region decision first ([release gates](../docs/06-delivery/RELEASE_GATES.md)).

1. Apply the files in `migrations/` in order (`supabase db push`).
2. As the project owner, give the two logins a password that is stored only in the hosting platform's secrets:
   `alter role hp_api_login login password '…'; alter role hp_worker_login login password '…';`
3. Fill in the settings named in [`.env.example`](../.env.example). The worker has the project's secret key; the API must not.
4. Use asymmetric sign-in keys (ES256). The API refuses tokens signed with a shared secret.
5. Publish a consent notice only after its wording is reviewed. With no row in `hp.notices`, no consent can be recorded.

Features stay off until `contracts/feature-flags.json` changes in a reviewed pull request.

## Storage for encrypted backups

Create one **private** bucket and an S3 access key for storage, then fill in the five `STORAGE_` settings for both the API and the worker. Without them backup answers "not available" and everything else works. Storage must refuse files over 10 MB and must not be public.

## After restoring a backup

Before anyone can sign in, load the latest exported `hp.tombstones` and run `select hp.reapply_tombstones();` as `hp_operator`. It ends again every account, consent, relationship, phone, vault, delegation, membership and staff role that had ended since the backup. Export `hp.tombstones` on its own, more often than full backups.

## Testing

`pnpm --filter @herpages/service-db test` starts a throwaway PostgreSQL from the installed server packages, applies these files as an owner without superuser rights, and tests against it.
