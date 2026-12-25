# Operations and incident runbook

## Prelaunch ownership

Name product, engineering, privacy, safeguarding, editorial, support and security incident owners. These roles are not staffed merely because this file lists them. A founder working remotely can coordinate operations, but an unstaffed safety/moderation function is a launch blocker.

## Environments

Development: synthetic data and mock integrations. Staging: isolated accounts/keys/buckets, test processors and no real child data without approved protocol. Production: explicit approvals, least privilege, region/processor inventory, signed release and monitoring. No builder preview uses production credentials.

## Daily/weekly operations

Review failed backups, deletion jobs, queue age, revoked access anomalies, catalog recheck/expiry, billing errors and support cases. Weekly review source freshness, cost budgets, access grants, dependencies and incidents. Operational dashboards show redacted counts, not journals or exact interests.

## Incident procedure

1. Triage and contain: disable the affected connected feature, revoke compromised credentials, preserve lawful minimal evidence. Preserve local vault/export/help access where safe.
2. Determine scope using redacted logs and authorized investigation; do not demand users upload entire vaults.
3. Privacy/security lead and counsel assess notification/reporting obligations and deadlines. Applicable CERT-In directions can require rapid reporting; the runbook must be verified for the entity and incident. [S13]
4. Communicate known facts, uncertainty and user actions; no 'no data affected' claim before evidence.
5. Fix and verify against the exact affected builds, rotate relevant keys/credentials, and reconcile deletion/revocation on restored systems.
6. Review causes and publish an appropriate sanitized incident summary.

## Specific runbooks

**Lost key:** explain available trusted-device/recovery options. Account reset cannot decrypt. Do not create an employee bypass.

**Backup outage:** keep local writes, show pending/failed status, pause destructive retention, resume safely and verify complete snapshots.

**Cross-tenant exposure:** disable relevant route/export, revoke grants, preserve evidence, assess affected records and notify under the approved process.

**Unsafe opportunity:** suspend listing, review destination/source, notify affected applicants through minimal approved channels and record correction.

**Moderation overload:** limit/pause publishing and mentoring, show actual coverage, prioritize urgent reports and keep official resources available.

**Provider/AI change:** disable gateway if contract/privacy behavior changes; do not automatically reroute private input to a different processor.

**Bad client release:** stop rollout/OTA as applicable, publish minimum safe version and preserve local export; signing does not guarantee code was benign.

## What to run on this system

Nothing is hosted yet, so nobody has done these on a live system. The database steps are run by automated tests on a real PostgreSQL. "Owner" means the project owner connected to the database, in one transaction: `begin; set local role hp_operator; …; commit;`. If PostgreSQL refuses the role, run `grant hp_operator to current_user with set true;` once. Each step below is recorded without personal details, except cover and budget changes, which leave only the new value.

| Situation | Who | What to run |
|---|---|---|
| See how the service is doing | Operations role | The website's `/work/operations`. It shows counts and never a record |
| Stop circles or the AI helper now | Operations role | The two stop buttons on that page |
| Start circles again | Owner | `select hp.set_moderation_cover('<from>', '<until>');` for at most 31 days, with two or more trained moderators holding the role |
| Allow the AI helper to spend again | Owner | `select hp.set_assistance_budget(<millionths of the billing currency per month>);` |
| Give or take back a staff role | Owner | `select hp.grant_staff_role('<person>', 'editor', 90);` with `editor`, `org_verifier`, `moderator`, `privacy` or `operations`, for at most 180 days. `select hp.revoke_staff_role('<role record>');` |
| An account was stolen | Owner | `select hp.lock_account('<person>', 'stolen_account');` and, after checking who is asking, `select hp.unlock_account('<person>');`. Every older sign-in stops working. First see whether she has a check-in running: while locked she cannot answer it, so her contacts will be told, also at its last answer |
| A sign-in key was stolen | Owner | Replace the key at the sign-in service, then `select hp.sign_everyone_out();` |
| Keep records for a legal reason | Owner | `select hp.place_hold('principal:<person>', 'legal_claim');`, later `select hp.release_hold('<hold>');`, which lets a waiting deletion continue |
| Staff member lost the authenticator app | Owner | Check who is asking by a second route, then delete that factor for that person at the sign-in service ([admin call](https://supabase.com/docs/reference/javascript/auth-admin-mfa-deletefactor)) and run `hp.lock_account` if there is any doubt. There is no screen for this, on purpose: it removes the second step |
| Change the key for applicants' answers | Engineering | Add `"2:<new key>"` to `FIELD_KEYS` and keep `1`. New answers use 2. Old answers are **not** encrypted again, so keep key 1 until the last program that used it has closed and its answers are gone. After a leak, treat answers under the leaked key as exposed |
| Change a login password or storage key | Engineering | Change it at the host, change the setting, restart the API and the worker, then retire the old one |
| Stop everything | Engineering | Stop the API. Private Pages, the encrypted copy and the help numbers keep working on every phone. Nobody can answer a running check-in meanwhile, so her contacts will be told. Leave the worker running for that, unless the worker is the problem |

### Signs of trouble

- `GET /ready` fails while `/health` answers: the database cannot be reached.
- The worker writes a `queue` line every minute. No line for two minutes means it stopped. New check-ins are then refused by themselves, and people with one running must be told by another route.
- `pass_failed` lines count up: read `kind`, which never contains anybody's data.

### Making and restoring a backup

```sh
SOURCE_URL=… supabase/backup.sh herpages.dump        # on schedule
SOURCE_URL=… supabase/export-endings.sh endings.csv  # far more often, stored elsewhere
TARGET_URL=… supabase/restore.sh herpages.dump endings.csv
```

`restore.sh` accepts only an empty database and refuses to run without the list of endings. It makes the roles, restores, ends again everything people had ended since the backup, signs everyone out, and checks that row-level security came back. Afterwards give the two logins new passwords, sign in with a made-up account, and only then point the API at it. What people *did* between the backup and the failure is lost: tell them. An account unlocked after the backup is locked again and has to be unlocked once more.

The sign-in service and the encrypted files in storage are separate systems with their own backups. The worker erases a deleted person's files again by itself. If the sign-in service was restored too, deleted people's email addresses are back there. Find them with `select u.id from auth.users u left join hp.principals p on p.auth_user_id = u.id where p.id is null;`, look at the list, and delete those sign-ins.

`packages/service-db/src/__tests__/restore.test.ts` rehearses this with the same three scripts, from one PostgreSQL server to a second, empty one.

## Backup and disaster recovery

Service database backups protect service records, not user-held encryption keys. Test RPO/RTO separately from last user snapshot. Restore to isolated environment, apply deletion/revocation tombstones, verify access policies and only then restore traffic. Rehearse key rotation and interrupted migrations.

## Support privacy

Use case-scoped diagnostics and explicit user-selected screenshots/text. No screen-sharing request that exposes a child's whole history. Verify identity before service changes but do not retain unnecessary proof. Support cannot recover an absent vault key or override adulthood ownership through a relative's request.
