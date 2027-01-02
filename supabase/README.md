# HerPages service database

Plain PostgreSQL migrations that a Supabase project can apply unchanged. No project is connected, nothing is deployed, and private Pages have no table here.

## How it is protected

- Everything is in schema `hp`. Do **not** add `hp` to the project's exposed schemas; the phone and the website talk to the HerPages API, never to the database.
- Row-level security is on for every table. The API can read what the signed-in person may see and cannot write to any table directly. Every change goes through a function that checks authority again and writes its audit line and event in the same transaction.
- Two logins, `hp_api_login` and `hp_worker_login`, own nothing and must choose a narrower role for each transaction.
- `hp_assurance` (records an age or guardian check) and `hp_operator` (staff roles, legal holds, restores) are not reachable from the API. `hp_billing` (records payments and refunds) is for a future payment adapter and is not reachable from the API either.

## Setting up a project

This needs the owner's go-ahead and a region decision first ([release gates](../docs/06-delivery/RELEASE_GATES.md)). Two commands do the work and can be repeated at any time. They run on Windows, macOS and Linux with Node 22 or newer.

1. Make a new, empty project in Supabase. For trying things out with made-up people, make one of its own and never use it for real ones.
2. Run `pnpm install`, then `pnpm project:setup`. The first time it only makes `.herpages/owner.env`, a file with seven empty values and a note beside each that says where in Supabase to find it. Fill it in and save it. Git ignores that folder, and the commands keep it to your own account on the computer, on Windows too; `pnpm project:check` says so under "Keys on this computer".
3. Run `pnpm project:setup` again. It applies the database steps, gives the two logins new passwords, makes the private storage and writes one settings file each for the API, the worker, the website and the phone app. Then it tries everything out.
4. Do what the `LOOK` and `PROBLEM` lines say, and run `pnpm project:check` until there is no `PROBLEM` left. The likely ones on a new project:
   - **Signing keys.** The API refuses sign-ins signed with a shared secret. If the project still uses one: Project Settings, JWT Keys, "Migrate JWT secret", then "Rotate keys" ([Supabase's description](https://supabase.com/docs/guides/auth/signing-keys)).
   - **Sending email.** Supabase's own service is only for your own team and sends a few an hour ([limits](https://supabase.com/docs/guides/auth/rate-limits)). Connect your own under Authentication, Emails, SMTP Settings before anybody else signs in.
   - **The email with the code.** Copy [`email-template.html`](email-template.html) into both "Magic link or OTP" and "Confirm sign up" under Authentication, Emails. Without it people get a link, and HerPages asks for a code. A Free plan project made on or after 3 June 2026 shows "Set up custom SMTP to edit templates" there: Supabase lets it change the emails only once its own email service is connected ([Supabase's description](https://supabase.com/docs/guides/auth/auth-email-templates)). Made-up people do not need the email: `pnpm project:person` prints their code.
5. Keep a copy of `FIELD_KEYS` from `.herpages/api.env` in a password manager. It is the only key to applicants' answers.

What the check does: signs in a made-up person with a code and deletes that sign-in again, stores and deletes a file, asks for the tables from outside, tries whether each login can do more than its part, and compares the database steps with the repository. It leaves nothing behind and prints no key.

| Command | What it is for |
|---|---|
| `pnpm project:person <email> --adult --role editor` | A sign-in for a colleague or a made-up person, with a staff role for 90 days. It prints a code, so no email is needed. `--adult` is your word that this person is one |
| `pnpm project:try` | Runs the API, the worker and the website on this computer against the project, with the parts that wait for expert reviews switched on. It refuses unless `MADE_UP_PEOPLE_ONLY='yes'` stands in `owner.env`, and only this computer can reach it. Build the website once before: `pnpm --filter @herpages/web build`. **Signing in while it runs:** type any address ending in `@example.com` in the website or the app; the code appears in the window where this runs and no email is sent. Supabase's own email refuses such an address, so for this kind of project a small go-between on port 3002 answers "send me a code" itself, with the project's secret key, and passes every other sign-in call on to the project, which checks the code. It gives no code to any other address |
| `pnpm project:walk` | Goes through every part of the service once against the project, with five made-up people who leave again: sign-in with a second step, an organization, a listing, an activity, an application, an encrypted backup and its return on a new phone, a circle with a report and an appeal, mentoring, a check-in, the AI helper, her export, leaving. It starts what `pnpm project:try` starts, under the same condition, says `OK` or `FAULT` for each part and stops everything again. The organization, the listing and the circles it made stay in the project, closed and named "Made-up" |
| `pnpm project:phone` | Points the Android app at the project and lets a phone on a cable, or the emulator, reach the API on this computer. For a project of made-up people the app is built to sign in through the go-between of `pnpm project:try`, which must be running. Then `pnpm --filter @herpages/mobile android --device`. **On Windows** the build needs three things first, or it stops in the C++ step with `ninja: error: manifest 'build.ninja' still dirty after 100 tries`: `JAVA_HOME` naming a whole JDK 17 or 21; `ANDROID_HOME` naming the SDK (Android Studio puts it in `%LOCALAPPDATA%\Android\Sdk` and sets neither); and CMake 3.31.6 from Android Studio's SDK Tools with the line `android.cmakeVersion=3.31.6` in `%USERPROFILE%\.gradle\gradle.properties`, because the SDK's usual CMake cannot open the long file paths this build makes ([Expo's description](https://docs.expo.dev/troubleshooting/windows-long-paths/)) |

By hand instead: `supabase db push` applies the same files, and both ways keep the same list of what was applied.

Circles stay read-only until `hp.set_moderation_cover(from, until)` names a period with trained moderators, and AI requests are refused until `hp.set_assistance_budget(...)` is above zero. Both run as `hp_operator`. With no reviewed row in `hp.notices`, no consent can be recorded. `project:try` adds unreviewed ones, and `project:check` then says that the project must not be used for real people.

Features stay off until `contracts/feature-flags.json` changes in a reviewed pull request.

## Hosting

The `Dockerfile` in the root builds three images: `api`, `worker` and `web`. They hold no setting and no key, run without administrator rights and work with a read-only file system. Give each one its own file from `.herpages`, and nothing else: the worker's has the project's secret key, the API must never see it.

- Set `API_HOST=0.0.0.0` where the host expects it, and `TRUSTED_PROXIES` to the number of proxies in front of the API. Too high a number lets a caller invent an address.
- Set `API_URL` for the website and `EXPO_PUBLIC_HERPAGES_API` for the phone app to the API's public `https://` address, in `.herpages/web.env` and `.herpages/phone.env`. A later setup keeps them.
- One API uses up to ten database connections and the worker three. Look at the pool size under Database, Settings before starting a second API.
- The website signs staff and partners in from the server, so Supabase counts them as one address (30 code requests in five minutes by default). Raise that limit before many partners join.
- The host in front of the website has to write `X-Forwarded-For` and `X-Forwarded-Host` itself and drop what a visitor sent. The website compares where a form comes from with that host name, and limits sign-in codes by that address; a visitor who could set them could get around both.
- Let that host refuse `TRACE`. The website answers it with an error and sends nothing back, but it cannot refuse it by itself.

`services/project/e2e/containers.ts` starts the three images against an empty database, and CI runs it.

## Storage for encrypted backups

The setup makes one **private** bucket, `herpages-encrypted-backups`, that refuses files over 10 MB. The five `STORAGE_` settings are the same for the API and the worker. Without them backup answers "not available" and everything else works.

## Backup and restore

`backup.sh`, `export-endings.sh` and `restore.sh` do the work; the steps are in the [runbook](../docs/06-delivery/OPERATIONS_RUNBOOK.md#making-and-restoring-a-backup). A backup alone would bring back deleted accounts and withdrawn consents. The list of endings (`hp.tombstones`) prevents that, so export it far more often than full backups and keep it somewhere else.

## Testing

`pnpm --filter @herpages/service-db test` starts a throwaway PostgreSQL from the installed server packages, applies these files as an owner without superuser rights, and tests against it.
