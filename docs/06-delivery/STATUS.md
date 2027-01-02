# Implementation status

**As of:** 2026-12-27. **Baseline:** 1.0. **Repository:** APReddy-AutoBotz/HerPages.

| Area | Specified | Implemented application | Verified evidence | Specialist approved | Released |
|---|---|---|---|---|---|
| Portable workspace and skeleton (HP-002) | Yes | Yes — monorepo, packages, app shells | Fresh GitHub CI | No | No |
| Native encrypted vault/recovery (HP-003) | Yes, crypto profile gated | **Portable spike implemented and corrective security review applied** | Frozen-install GitHub CI, 33 vault-native tests; Android 14 emulator run; physical phone and iPhone NOT RUN; cryptography review NOT DONE | No | No |
| Service: account, consent, relationships, deletion, export (HP-007, HP-014, HP-015) | Yes | Yes — database, API and worker; every feature switch off; nothing hosted | 142 checks on a real PostgreSQL, including cross-person and cross-organization denials; no hosted run | No | No |
| Encrypted cloud backup, adding phones, handover at 18, delegated help (HP-008, HP-009) | Yes | Service, phone package and phone screens; the screens are hidden until the app has a service address; no storage connected, switched off | 20 browser journeys on the phone app with several simulated phones against the real API, plus database, storage and worker tests; cryptography review NOT DONE | No | No |
| Private Pages, onboarding, chapters (HP-005, HP-010, part of HP-024) | Yes | Yes — runs on the encrypted store on a phone and on throwaway memory in the browser demo | Repository tests on SQLite, browser journeys, automated accessibility checks, Android 14 emulator run; physical phone NOT RUN | No | No |
| Encrypted copy, recovery words, photos, local deletion (HP-006) | Yes | Yes — export, check, restore on a clean install, encrypted photos | 12 archive tests (tampering, wrong words, clean restore), 3 browser journeys, Android 14 emulator run; physical phone NOT RUN; cryptography review NOT DONE | No | No |
| Goals, routines, activities, Discover, Help (HP-012, HP-013, HP-020) | Yes | Yes — with fictional listings. Activities can go through the editors' desk; until one has, the app shows its own, marked as unreviewed | Matching, recurrence and expiry tests; browser journeys | No | No |
| Lifecycle/capability engine (HP-004) | Yes | Yes — portable policy + state machines | Vitest golden-policy cases; docs validator | No | No |
| Editorial catalog and partner workflows (HP-011, HP-016) | Yes | Yes — service, organization workspace, editors' desk, public list, and applying on the phone; not hosted, applications switched off | Service checks above, 2 phone journeys and 10 browser journeys against the real API and PostgreSQL, with automated accessibility checks | No | No |
| Adult circles, moderation, mentoring (HP-018, HP-019) | Yes | Service, moderators' desk, mentoring pages and phone screens; switched off | Database, API and worker tests plus 3 browser journeys and 2 phone journeys with two people; no real moderators, no child-safety review | No | No |
| Cloud AI for adults (HP-017) | Yes | Gateway, screening, answer checks and an evaluation set; **no supplier chosen**; phone screens; switched off | 48 tests and 2 phone journeys with a stand-in model; NOT RUN against any real model | No | No |
| Plans and paid seats (HP-022) | Yes | Limits, seats, grace period and refunds in the service; no store or payment provider; switched off | Database and API tests | No | No |
| Check-ins with trusted people (HP-021) | Yes | Service and phone screens; no push service and no position sharing on the phone; switched off | Database, API and worker tests and a journey with two phones in a browser; no run on a real phone; safety review NOT DONE | No | No |

## Repository repair, 2026-12-25

Transfers after the HP-003 review left four nested copies of the project on `main` and replaced the pnpm lockfile, so CI had been failing since 2026-09-17. The copies were compared by content hash and removed, HP-004 was recovered from them, and the last working lockfile was restored. See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).

HP-004 review found and fixed two defects: a minor could enter the personal vault when only the adult gate was open, and a 17-year-old marked `adult` could act as a guardian. Portable policy tests: 19.

## Stages 1 and 2, 2026-12-25

**Requirements:** FR-001, FR-002, FR-003, FR-005, FR-015, FR-023 to FR-027, FR-030, FR-032, FR-041, FR-042, FR-059.

Implemented: onboarding with an under-18 refusal, a guardian explanation without data collection, eleven fictional sample people, Pages with encrypted autosaved drafts, search, tags and milestones, goals with steps, routines with quiet hours, activities, on-device matching with stated reasons, a leave-app warning before any application site, an offline list of official Indian help numbers, chapter styles, dark mode, three text sizes, simple navigation, locking and whole-vault deletion.

Limits that must stay visible:

- The phone build has run on an Android emulator (stage 4 below) and in Apple's iPhone simulator (stage 16), not on a physical phone of either kind.
- Listings are invented. No activity has been reviewed by a person yet (the desk for it came with stage 14). Help numbers were read on government pages on 2026-12-25, but nobody has placed a test call.
- Telugu exists as an unchecked draft since stage 15; a person has to review it (FR-060).
- Reminders for routines were added in stage 9.
- Automated accessibility checks do not replace a screen-reader session with real users.

## Stage 3, 2026-12-25

**Requirements:** FR-004, FR-006, FR-007, and the local half of FR-009.

A person can write down 24 recovery words, prove it, save one encrypted file with everything in it, check that file, and open it on a clean install. Photos are redrawn as new JPEGs, which removes the place and camera details, then encrypted with a key of their own. Temporary picker files are deleted after use and again at the next start. The format is documented in [ARCHIVE_FORMAT.md](../04-trust/ARCHIVE_FORMAT.md).

Run it: `pnpm --filter @herpages/mobile build`, then `pnpm --filter @herpages/mobile test:journeys`.

## Stage 4, 2026-12-25

The Android app was built by GitHub and used on an Android 14 emulator, offline, by a script that finds words on the screen and taps them. All eleven steps passed on 17a7a19 ([run 51786885435](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/51786885435), which also keeps the installable file for 30 days):

setting up; writing a Page and finding it by a word; adding a photo; keeping a draft when Android ends the app; showing and checking the 24 words; saving an encrypted copy to a folder; restoring on a clean install from the file and the words alone; asking for the phone's own lock; deleting everything with its key; opening help and handing a number to the dialler. After use and again while locked, every file in the app's private folder and the device log were searched for the text that had been typed, in two encodings. Nothing readable was found, the database had no readable header and no temporary file was left.

Corrected on 27 December 2026: the step "adding a photo" passed because it looked for the photo's "Remove" button. The photo itself did not show on Android until the repair of that day, and the step now looks at the photo (see "A photo that did not open on Android").

A twelfth step, the reminder of stage 9, was added later. All twelve passed on f5f4e47 ([run 51801083598](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/51801083598)). In the run before it the device log did hold typed text. Android's own screen-reading tool, which the test uses to find words, had written it. The check now sets aside that tool's lines only, prints how many there were, and fails on a line from anything else: five came from the tool and none from the app.

Limits that must stay visible: this was an emulator, so nothing is known about hardware key storage, fingerprint prompts, speed or battery on a real phone. Text was entered as from a plugged-in keyboard, so whether the on-screen keyboard leaves room for the buttons was not checked. The file is signed with a public test key and must never go to a store. An iPhone simulator came with stage 16.

## Stage 5, 2026-12-25

**Requirements:** FR-016 to FR-018, FR-028, FR-029, FR-031, FR-033 to FR-035, FR-050 to FR-056 (service side).

`supabase/migrations` holds the service database, `services/api` the API and `services/worker` the background jobs. The set-up steps are in [supabase/README.md](../../supabase/README.md).

What the tests prove on a real PostgreSQL: nobody can mark themselves an adult, a guardian or staff; a listing cannot be approved by its author or their organization; one organization cannot read another's applications; withdrawing consent erases the answers and stops queued messages in the same step; a deleted account stays deleted after an old backup is restored; a token from before "sign out everywhere" is refused even after a refresh; logs contain no person, record or typed text. Five rules were broken on purpose to confirm the tests notice.

Limits that must stay visible:

- No Supabase project is connected and nothing is hosted. The sign-in provider is a stand-in in tests.
- No assurance provider is chosen, so in practice no account can become an adult's or a guardian's yet.
- Consent notices have not been written by a lawyer. The database accepts no consent until one is entered.
- No push provider is approved. Messages are queued and never sent.
- Retention periods are placeholders waiting for legal review.

## Stage 6, 2026-12-25

**Requirements:** FR-009 to FR-014, FR-019, FR-020, FR-022, FR-050.

`packages/vault-backup` is the phone's part, `services/api/src/routes/backup.ts` the service's. The choices and their reasons are in ADR-018.

What the tests prove, running the phone code against the real API and PostgreSQL: a new phone gets everything back with only the account and the words; nothing readable, no word and no key is in any request, stored file or log; a photo is sent once; a lost answer or an interruption does not lose or repeat a backup; two phones never overwrite each other; a lost phone, a stolen sign-in or a copied request opens nothing; a file changed in storage, or an old backup passed off as new, is refused; a guardian's access stops by itself when the child turns 18, and the handover needs both the confirmed adult and new words. Twelve rules were broken on purpose. Nine were noticed at once, and the tests were sharpened until all twelve were.

Limits that must stay visible:

- The screens for backup and sign-in were added in stage 10 and stay hidden without a service address.
- No real storage service has been used. The link format was checked against a local stand-in.
- The cryptography has not been reviewed by an independent specialist. Use no real private data.
- HPKE needs a secure random source on the phone; that has not been run on a device.
- No assurance provider exists, so nobody can really be confirmed as the adult a child has become.

## Stage 7, 2026-12-25

**Requirements:** FR-028, FR-029, FR-031, FR-033 to FR-035 (screens). **Screens:** UI-24, UI-25 and the public pages.

`apps/web` has the public pages (home, opportunities, help numbers, how information is handled) and, behind an emailed code and an authenticator app, a workspace for organizations and a desk for editors. The choices are in ADR-019.

Try it with invented content, no account and nothing to configure: `pnpm --filter @herpages/web build`, then `pnpm --filter @herpages/web demo`. It starts a throwaway PostgreSQL (version 16 has to be installed), the real API, a stand-in for the sign-in service that prints its codes, and the website.

What the browser journeys prove: an organization's draft reaches the public list only through a verified organization and a different person; a reader's report comes first on the editors' desk and is not shown to the organization; a change takes a listing out of the list, and the editor sees what changed next to what was approved; another organization, a removed member and a one-step sign-in get nowhere; an organization reads only the answers its program asked for, and opening them is recorded; the pages work without scripts, in light and dark, at 320 pixels wide, and set no cookie for a reader. The journeys found four defects that were fixed: a taken-down listing could linger in a page cache, one visitor's reports used up everybody's limit, the answer to a report was hidden without scripts, and work started before the second sign-in step was lost.

Limits that must stay visible:

- No Supabase project is connected and nothing is hosted. Without one the public pages open and say that listings and sign-in are not open yet.
- An editor has to compare a listing with the organizer's page personally. No link is fetched automatically (FR-031 is met by re-check dates and reports).
- Someone who loses their authenticator app needs an administrator, and there is no screen for that yet.
- Nobody with a screen reader has tried the pages.

## Stage 8, 2026-12-25

**Requirements:** FR-036 to FR-040, FR-043, FR-044, FR-046 to FR-048, FR-057, FR-063. Everything here is behind switches that stay off (gates G4 to G7). The choices are in ADR-020.

- **Circles.** Confirmed adults who agreed can join under a chosen name. Nobody sees an account, age, place or photo, and there are no private messages. A post that seems to hold contact details waits for a moderator. Blocking works both ways at once and in every circle. Writing stops by itself when fewer than two moderators are on duty.
- **Moderation.** The website has a moderators' desk. Nobody reads a reported post before taking the case, reporters are never named, the person concerned reads the reason, and a different moderator decides an appeal. Marking a case for the safeguarding lead keeps its evidence and contacts nobody.
- **Mentoring.** An organization's owner checks people who offer and opens a program. A mentorship is a closed conversation of two, for a fixed number of weeks, under the same reporting and blocking.
- **Check-ins.** A missed check-in reminds her first and then tells the people she chose. The app says how far each message got ("waiting", "accepted by the push service", "opened", "acknowledged") and never more. A position is locked on her phone for each contact's phone and erased when the session ends. (Stage 11 corrected what happens at the end she chose.)
- **AI helper.** Two bounded uses: explain one published listing, and plan steps for one short adult goal. She reads the exact text, the supplier and what it keeps before anything is sent, and her approval works for that text only. Neither the text nor the answer is stored. The monthly budget starts at zero.
- **Plans.** Private Pages, the encrypted copy, export, deletion and official help are part of every plan. A payer never sees what the other person does with a seat.
- **After a restored backup,** taken-back posts, blocks, suspensions, ended contacts and refunds stay as they were.

Checks: 127 database tests, 60 API tests, 18 worker tests, 48 AI helper tests and 13 browser journeys. Ten deliberate breaks of the new API and worker rules were all noticed by the tests.

Limits that must stay visible:

- The phone screens were added in stage 11, those for plans and paid seats in stage 13.
- The contact-detail and danger word lists miss things. They cover English and a few Telugu and Hindi phrases.
- No AI supplier, push service, payment provider or age-check provider has been chosen. No real moderator has been trained.
- The evaluation set has 156 invented cases. The plan asks for people to judge the answers as well, and nobody has.

## Stage 9, 2026-12-25

**Requirements:** FR-025, FR-051, FR-052, FR-055, FR-058, FR-061 (written part), FR-064. The choice behind it is ADR-021.

- **Operations page.** The person on duty sees counts, never a record, and can stop circles or the AI helper. Every look is recorded, and if it cannot be recorded nothing is shown. Starting again is for the owner.
- **A worker that stopped is noticed.** New check-ins are refused when the background worker has not been seen for two minutes.
- **Stolen accounts.** The owner can lock one account or sign everybody out. A lock survives a restored backup.
- **Backup and restore.** Three scripts, tried from one PostgreSQL server to a second, empty one. The first version lost the permissions on the schema and would have failed on a new project; the rehearsal showed it.
- **Reminders.** The phone can remind her of routines, if she asks it to. The phone keeps that plan outside the encrypted store and shows it on a locked screen, so it is given only a weekday, a time and one fixed sentence. Moments that several routines share ring once, quiet hours apply, and deleting everything stops them.
- **Runbook and [release manifest](RELEASE_MANIFEST.md).** Each database step in the runbook is run by a test.

Limits that must stay visible:

- Nobody has carried out the runbook on a hosted system, no people are assigned and no exercise was held.
- After a change of the key for applicants' answers, old answers stay under the old key until they are deleted.
- Phones may delay a reminder. On an Android phone, a reminder can ring at the old time zone's hour until the app is opened after travel.

## Stage 10, 2026-12-25

**Requirements:** FR-009 to FR-013, FR-019, FR-050 (screens). **Screens:** UI-15 and the sign-in part of onboarding.

The phone app has the screens for an account and its backup: sign in with an emailed code, read what will be stored and agree, back up now or once a day when the app opens, choose when another phone saved something newer, remove a phone, turn backup off, save what the service holds, sign out here or everywhere, and delete the account. A new phone opens the backup with the sign-in and the 24 words.

- **Nothing of it is visible today.** The app shows these screens only when it is built with a service address (`EXPO_PUBLIC_HERPAGES_API`, `EXPO_PUBLIC_SIGN_IN_URL`, `EXPO_PUBLIC_SIGN_IN_KEY`). Without one it makes no connection. With one, the service still refuses backup until its switch is on and an age check has confirmed an adult.
- **Tested** in a browser with two phones, against the real API and PostgreSQL. The email, the age check and the file storage are stand-ins.
- **Faults found on the way:** words replaced before backup was turned on, or twice without a connection, would have been refused for good. Somebody who turned backup off, or lost an only phone, could not turn it on again. A sign-in that ended elsewhere was reported as a missing connection. A demo built after a connected build could have carried the service's address.

Limits that must stay visible:

- These screens have not run on an Android emulator or phone against a service, because there is none it can reach.
- Approving a phone by its code got its screens in stage 12.
- The text she agrees to is a draft without legal review.

## Stage 11, 2026-12-25

**Requirements:** FR-018, FR-028, FR-030, FR-031, FR-036 to FR-040, FR-043, FR-044, FR-046, FR-047 (phone screens). **Screens:** UI-10, UI-11, UI-19 to UI-23.

The phone app now has the screens that were missing. Like the account, they are absent without a service address, and with one the service still refuses each part until its switch is on, an age check has confirmed an adult and she has agreed to that part.

- **Programs.** She sees who runs a program, fills in only what she wants to say, reads everything again, and sends it. She can take it back, and the organization can then no longer read it. A parent's address, which a program may ask of a minor, is never asked of her.
- **AI helper.** From a goal or a listing. She sees what comes from her, what HerPages adds, what the supplier keeps, and the exact text, before anything is sent. A sign of crisis leads to Help and is not sent.
- **Check-ins.** She asks people she trusts by a code they give her, starts a check-in, answers, asks for them at once, or ends it. They see on their own registered phone that she may need them. What she calls them stays on her phone.
- **Circles and mentoring.** Joining under a chosen name, writing, answering, reporting, blocking, taking back, leaving, reading a moderator's decision and asking for another look; offering to be a mentor, asking one, and ending it.
- **Published listings.** When connected, Discover shows the published list instead of the invented one and keeps it for reading without a connection. The request says nothing about her.

**Faults found on the way, now fixed**

- **A missed last check-in told nobody.** Everything stopped at the end she chose, so somebody who had gone silent by then was not missed, and people told shortly before saw it vanish. Now the end is when the last answer is due. Without one her people are told, and see it for up to twelve hours or until she answers. No position is taken after the end she chose.
- Nobody could see which organization would read an application before sending it.
- The phone would have opened a listing's link that is not a website, had the service ever sent one.
- The sign for "loading" had no name for a screen reader.

Checks: 8 journeys in a browser against the real API and PostgreSQL, three of them with two people at once, with automated accessibility checks and a 320-pixel screen. The organization, moderators, mentor's checks and AI supplier are invented.

Limits that must stay visible:

- None of this has run on an emulator or phone against a service, because there is none it can reach.
- **Check-ins cannot remind her,** because there is no push service. The app says so and asks her to set an alarm. Her people also see it only when they open the app. This is not ready for anybody to rely on.
- The phone does not share a position. The service part exists, unused.
- The four texts she agrees to are drafts without legal review. English only.

## Stage 12, 2026-12-26

**Requirements:** FR-009, FR-012. **Screens:** UI-15.

A new phone can be opened with the other phone instead of the 24 words. After signing in, the new phone asks how she wants to open her backup and shows a code. On the trusted phone she presses Add a new phone, points the camera at the code and is asked whether that phone is her own. Then the new phone fetches and opens the backup by itself. The words stay as the other way, and the only one when no phone is left. The choices are in ADR-026.

Tested in a browser with two phones, a real QR code and an invented camera, against the real API and PostgreSQL: no camera permission, something that is not a code, a code older than five minutes, nothing passed on before she agrees, and the secret in the code never in a request.

Limits that must stay visible: no real camera has read a code yet, and like everything about backup it stays hidden without a service address.

## Stage 19, 2026-12-26

**Requirements:** FR-055, NFR-05, NFR-09, NFR-18. **Task:** HP-023.

- **Many people at once.** `pnpm --filter @herpages/api load` fills a throwaway database with 20,000 invented people, 8,000 backups with 96,000 saved states, 60,000 posts and 3,000 listings, and asks the real API 26 questions with 40 requests at once. "What I've agreed to" took more than ten seconds at that size and "My applications" and the editors' queue more than half a second each, because a rule was worked out again for every record. The rules are the same but are worked out once now (`20261226000400_large_tables.sql`), and a test refuses a rule that goes back to that. Every question is answered within 0.6 seconds in 95 of 100 cases on four shared processors. This finds slow questions; it does not say how fast a hosted service is.
- **Damaged requests.** Every address of the API gets thousands of broken, oversized and hostile values. None makes it fail. A letter cut in half or a number that is too large used to be answered with "try again later"; it is now called a wrong value.
- **Sign-in on the website.** Supabase counts all partners as one address, so one visitor could have used up everybody's codes. Each visitor now has a limit of their own before that.
- **Links from outside** open no screen in the phone app.
- **Libraries.** 73 known holes, five of them critical, are down to 13 in code that HerPages never runs. Next.js, Zod, Fastify and Vitest were moved to repaired versions. A weekly check looks for new ones and for licenses nobody has agreed to: [DEPENDENCIES.md](../04-trust/DEPENDENCIES.md).
- **Open-source licenses** can be read in the app under Privacy and storage: 93 parts. The Java and Swift libraries that come with an installed app are still missing there.
- **A walk through every screen** of the app and page of the website, on a phone-sized and a computer-sized window.

NOT DONE: an outside security test, a load test on hosted servers.

## Stage 18, 2026-12-26

**Requirements:** FR-016, FR-017, FR-019, FR-020. **Tasks:** HP-007, HP-009. **Screen:** UI-14. **Decision:** ADR-029.

- **A guardian can ask to be confirmed,** agree separately to what is stored for a child, and take that back. No provider checks anybody yet, so nobody can get further than asking.
- **Each child has a notebook of her own** on the guardian's phone: its own encrypted file, its own key and its own photo folder. A line on every screen says whose Pages are open. Closing the app closes them.
- **At 18 her Pages close for the guardian.** The young adult signs in on her own phone, shows a code, and the guardian passes the key on once. She restores the Pages first and accepts afterwards, so a broken connection cannot leave her without them. Then she is asked to make recovery words of her own; until she has, no new backup is made, because somebody else knows the old words.
- **Either of them can stop a handover that looks wrong.** So can the young adult, on her own phone, before she takes over. It then waits for a person at HerPages, and her phone says so when she comes back later.
- A child's vault is no longer mistaken for the guardian's own when their account is read.

Tested in a browser against the real API and PostgreSQL, with a made-up guardian and a made-up young adult: keeping both notebooks apart, stopping, the handover with a camera reading the code, and stopping it. NOT RUN: a real phone, a real age or guardian check, legal and child-safety review. The switches stay off.

## Stage 17, 2026-12-26

**Requirements:** FR-064, NFR-09, NFR-10. **Tasks:** HP-007, HP-026. **Decision:** ADR-028.

- **One command sets up a Supabase project** and can be repeated: database steps, passwords for the two logins, the private storage and a settings file for each part. A second one tries it out and says in plain words what is wrong. The steps for the owner are in [supabase/README.md](../../supabase/README.md).
- **Trying everything out** runs on one computer against a project marked for made-up people. The API that gets hosted cannot do that.
- **The built API could not start.** The build left the HerPages packages out, which no test had noticed because tests run from the source. It is one complete file now, and CI starts it.
- **Server images** for the API, the worker and the website, without settings or keys, without administrator rights and with a read-only file system.
- The API and the worker refuse a database on another computer unless they can check its certificate.

Tested against an empty PostgreSQL that asks for passwords and a stand-in that answers like Supabase: setup twice, every fault the check knows, staff, trying out, and the three images. NOT RUN: a real Supabase project, Windows, a real phone on a cable.

## Stage 16, 2026-12-26

**Requirements:** FR-008 to FR-014. **Tasks:** HP-003, HP-008.

- **The connected app on Android.** GitHub builds the app a second time with the address of a service on the same computer. A script uses it on an Android 14 emulator against the real API and a throwaway PostgreSQL, with a stand-in for her email, the age check and the storage of the backup. Eight steps: signing in with a code from an email; turning on the backup with recovery words; no readable sign-in in any file of the app; the camera asking first and opening; the backup opened on a new phone with the written words; the published list; a daughter's Pages in an encrypted notebook of their own; deleting the account and keeping the Pages. With the fourteen offline steps that makes twenty-two, and all passed on ec33396 ([run 52023202056](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52023202056), which keeps the installable file for 30 days).
- **The first runs on an iPhone.** GitHub builds the app for Apple's simulator (an iPhone 17 with iOS 26.5) and a tool presses what a finger would press. The app is opened once from the home screen and has to stay open. Then come three sittings: the welcome, Telugu and the help numbers, setting up and writing a Page; the next day, locked, opened for her face, signing in and turning on an encrypted backup; the backup opened on a new iPhone with the written words, then everything deleted. After the first two sittings every file the app left on the phone is read for what she typed, her recovery words and her sign-in. All of it passed on ec33396 ([run 52023202081](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52023202081)), when the job was run a second time. The first time on that commit the second sitting stopped at the phone's own question for her face; see the known problem below.

What the iPhone runs found in the app, all repaired:

- The help numbers were cut off, and the keyboard did not go away after writing.
- The keyboard covered the button below a field.
- Pressing the name of a field did not put the cursor in it.
- A slow answer to the phone's own question for her face locked the notebook in the moment it opened (`apps/mobile/src/vault/away.ts`).
- The phone's web cache kept a readable copy of her sign-in. It is described under the security round below.

The test itself had to learn four things about the simulator and its tool: the tool's helper starts anew for every flow and takes a minute or more, so a sitting is one flow; the phone's own face question is answered by the simulator's enrolled face; the first opening of a freshly installed app seems to take longer than the tool waits (not proven), so the app is opened by hand first; and a row lying under the glass tab bar counts as visible to the tool, whose press then goes to the bar, so on the five main screens the page is pulled up first, as the Android test already did.

**Known problems of the test.** Four things have stopped iPhone runs that the app's code does not explain. Behind the first and the fourth is a test computer that is busy with itself: the phone's own notes say since 2026-12-27 that the simulator was many times slower than usual each time, and the first run in which the Mac wrote down what it was doing found it with a load of 400 on three processors. The journey now waits for the Mac before it uses the phone (the fourth point below), and the first run that did so passed. The second and third are not explained yet; a busy computer is the first suspect for both.

- *The phone's question for her face.* The simulator's Face ID is pretended from outside: a program shows the phone a matching face. Of the thirteen runs that came as far as the locked notebook, it opened in ten; among them the run on 8de6d24, the commit that was merged ([run 52029005788](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52029005788)), the run on main after the merge ([run 52031857431](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52031857431)), the first run that kept the phone's own notes ([run 52038077488](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52038077488)), the first run in which one program showed her face ([run 52042400726](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52042400726)), the first run with the words for a phone without a screen lock ([run 52046131684](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52046131684)) the run on main with them ([run 52050446246](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52050446246), which failed later for the third reason below) and the first run with the corrected gate ([run 52054852556](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52054852556), which failed later at a sitting that has been taken out again, see "A phone without a screen lock"). Three times the app said that it was still locked, as it does when the phone's own check fails or is cancelled.
  - *The first refusal* (ec33396, the first time the job ran) came before the phone's notes were kept, and nothing that run kept says why. The tool pressed Unlock and looked at the screen again 7.4 s later; by then the app said so.
  - *The second refusal* is explained by the phone's own notes ([run 52045293232](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52045293232), on main). Until her press nothing had asked that phone who was holding it, so the simulator's service for that question was not running and was started by it. A third of a second after the service had started, the app's question arrived, and a tenth of a second later the service wrote a fault: it could not make the connection over which its sheet is put on the screen. The program that draws the sheet then wrote that its request had come without that connection. 2.3 s after the app had asked, the phone answered "Authentication canceled" by itself. It never began to look for a face, although the test showed it one twice a second all the while. Nobody was asked and nobody refused. The app stayed locked and said so, which is what it has to do with that answer.
  - *The third refusal* ([run 52059099137](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52059099137), the second push of pull request 22) took another form. The service was running this time and handed out the connection for its sheet. The program that draws the sheet is started for every question, in every run whose notes are kept, and here its first sign of life came 17.3 s after the service had asked for it. The service waits five seconds. It wrote as an error that the sheet had not come up in time, and the app was given that as its answer, "UI activation timed out after 5 seconds", 16.7 s after it had asked. The phone never began to look for a face. The app stayed locked and said so.
  - *What the refusals with notes share.* In both, the simulator was many times slower than usual in the seconds around her press. The tool's helper notes how long every press takes it: the press on Unlock took 6.0 s in the second refusal and 10.5 s in the third, and 0.7 s in the one run that opened and printed the figure (run 52050446246). In the third refusal the service asked for its sheet 4.1 s after the app's question. In the four runs that opened and kept their notes it did so 0.04 to 0.07 s after, and the sheet was up 1.0 to 1.3 s later, well inside the five seconds. So both forms are what the simulator's own service does when the computer under it has no time for it: once it tripped over its own start, once it gave up waiting. What the computer was busy with is not known, because the phone's notes are about the phone.
  - *A lead, and since the fourth point below more than that.* All three refusals came in runs that found the app already built, so that the journey began about three minutes after the job had started on a computer that GitHub had just switched on: three of seven such runs since ec33396. The four runs that built the app first, a quarter of an hour of work, all opened. An eighth run of the first kind was the first to have the Mac's own notes, and they show a computer that had far too much to do from the start.
  - *What this is and is not.* Neither refusal is the app asking too early or the face being shown too late: the phone never came as far as looking. Of the two guesses this page had before, the second was right: the phone's own sheet never came up. Whether an iPhone in her hand can do the same is not known. The second form is reported for a real Mac, where the first question after logging in was answered with "UI activation timed out" ([Apple developer forums, thread 131437](https://developer.apple.com/forums/thread/131437)). The app's answer is right either way: it stays locked, and she presses again.
  - *Since the change for phones without a screen lock* the app asks the phone what is set up as soon as it starts, so the service is running long before her press. That is a consequence of that change and not its purpose. The first form has not come since. The second came with the service long running, because it is the program of the sheet that was late.
  - *The rule.* The sitting with her face begins again, once, in one case only: it failed, the phone never began to look for a face, and in the seconds around her press the phone itself wrote that its sheet did not come up: the service wrote the fault about its connection, or the program of the sheet wrote that it had no connection, or the service wrote as an error that the sheet had not come up in time. Nobody was asked then, the notebook is as locked as before, and the result of the run says in its line for that step that the sitting was begun again and why. The pictures and notes of the attempt that did not count are kept beside the others. A refusal after the phone began to look, or without such a note, fails the run as before, and Unlock is never pressed twice in one sitting. A sitting begins again once at most, whether for this or for a cancelled first press (below).
  - *How far the rule is tried.* On a stand-in for the Mac only: each form has come once, and when the second came the rule knew only the first. For each form: the sheet does not come up once (begins again, passes and says so); it never comes up (fails after the one new start); a cancelled first press and then no sheet in the same sitting (fails after the one new start). And for both: the fault is written but the phone began to look (fails with no new start); nobody is seen and no fault is written (fails with no new start); a cancelled first press and then a good sitting (passes).
  - *What the Mac is busy with* is written down since the third refusal, so none of the three has it. For as long as the journey lasts the Mac notes every three seconds how loaded it is, its six busiest programs, each with its share of a processor, and that share for all programs together; the simulator's programs are programs of the Mac and are among them. Every run prints one such line as each sitting begins and one for her first press, how long the simulator needed to make that press and the ones after it, and at its end forty of these lines from beginning to end. After a sitting that failed it prints a minute of these lines around her first press, or the lines through the whole sitting if nothing was pressed, and those around the last text that was typed. The first run with these notes named the cause at once (the fourth point below).
  - *What a good answer looks like*, from the phone's notes in run 52038077488: the app asked, the phone's sheet was up 1.3 s later and its Face ID sign 2.5 s later, the phone then began to look for her face, saw it 0.5 s after that, and the app had its answer 3.1 s after it had asked. In the three later runs that opened and kept their notes, the phone began to look 2.4 to 3.4 s after the app had asked.
  - *A fault of the test that the same notes showed.* The test started a new program on the Mac for every showing of the face, one a second whether or not the one before had finished. On that computer one such program took between 3 and 41 seconds, so they piled up (300 in six minutes), slowed everything else down, and once no face was shown for 38 seconds. Now one program inside the phone shows the face twice a second for the whole sitting (`notifyutil` waits between showings by itself; its published source says so). Should that program not start, the face is shown by one program at a time as it was at first, and the report says so. On GitHub this ran first in run 52042400726: the program was started once and ran until the sitting was over, the phone noted a showing every half second, and it saw her face five thousandths of a second after it began to look. The app had its answer 1.9 s after it had asked.
  - *What every run prints now*, also a good one: whether that program ran until the sitting was over, when she pressed Unlock, when the phone began to look for her face and how long it took to see it, and the steps of the answer. After a refusal it gives the reason the phone gave to the app, and says whether the phone wrote that its sheet did not come up. After a sitting that failed it prints everything the phone wrote from three seconds before she pressed Unlock to thirty seconds after. The flow does not press Unlock a second time, so that a fault of the app cannot hide behind a second try.
  - *Three things that report said wrongly in run 52042400726*, corrected since. It gave as the moment of the press the moment at which the tool began to look for the button, which in that run was seven seconds before the app asked for her face; it now gives the moment the tool says it pressed. It printed "What the programs said: Child process terminated with signal 15" in a good run, which is only what the simulator writes when the test itself ends its program after the sitting; what the programs said is now printed only when one of them ended by itself. And of a note of the phone's that runs over several lines it kept the first line only, so the answer the app was given was cut off where it began; such a note is now kept whole.
- *A press that does nothing.* Four times the first press of a part had no effect, and once a later press (the last point but one here): the tool reported the press as made and the screen stayed as it was. Three of them were in early runs, when every small part started the tool's helper anew. The fourth was the run on b129e3a ([run 52031934708](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52031934708)): the row for Telugu on the welcome screen, on a computer that had just built the app. The pictures before and after that press show the same finished welcome screen, and the app had been opened once and had not fallen over. The makers of the tool describe this in their [issue 3686](https://github.com/mobile-dev-inc/Maestro/issues/3686): for every press the simulator makes a touch screen that exists for that one press, and on a busy computer the touch can arrive before the phone's input system knows the new screen. The phone then cancels the touch, the app is told that a finger came and went away without pressing, and the tool still reports a press. They see it mostly at the first press after the helper starts, and their newest version (2.14.0) presses in the same way. For those four it is their finding and not this project's: none of those runs kept the phone's notes of the press. The fifth did.
  - *What the phone writes in a good run*, from run 52038077488: for the 53 presses of the three sittings, and for every pull and typed word, the phone made such a touch screen and took it away again, 93 times in all and each time with no finger on it, which is how a touch ordinarily ends. It wrote no line about cancelling a touch that was down and none about a touch it could not place. Reading the notes took 15 to 35 seconds a sitting. Run 52042400726 counted the same with the corrected report: 53 presses, 93 touch screens made and taken away, none with a finger down, no line about cancelling. Run 52046131684 had one line about a touch screen the phone did not know, 2.3 s after a press that had its effect and in a sitting that passed, so such a line by itself says nothing, as the rule below assumes.
  - *What the first report got wrong.* It counted those 93 ordinary notes as cancelled touches, and it counted the note that the reading tool leaves about its own question, which repeats the words that are looked for. Both are corrected: the ordinary notes are counted as what they are, and the tool's own note is left out.
  - *The rule.* The test reads the notes after every sitting, also a good one. One case begins a sitting again, once, and the result of the run says so: the sitting failed, exactly one press was made in it, and from that press on the phone itself wrote that it took a touch screen away while a finger was down, that it cancelled what was down, or that it left out a part of a touch. A touch screen that goes with no finger on it does not count, and a line about a touch screen the phone did not know does not count by itself. In every other case a press that does nothing fails the run as before, and no press is ever made twice. After a sitting that failed, the report also prints what the phone noted from two seconds before her first press to twenty seconds after.
  - *The first one with the phone's notes* ([run 52086925215](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52086925215), the third push of pull request 23). It was not a first press. In the sitting with somebody else's face the tool pressed "Cancel" on the phone's own sheet, its second press of that sitting, reported the press as made at the middle of the button, and the helper noted that it took 0.5 s. 0.8 s after the tool's report the phone noted a touch from a touch screen it did not know, then ten times that it had not seen the beginning of that touch and left the event out, and 1.05 s after the report it took the touch screen away while the finger was still down and cancelled the touch. The sheet stayed as it was. Ten seconds before, the Mac had a load of 171 and its programs took 239 % of one processor between them. So what the makers of the tool describe is now this project's finding too, with the phone's own words: its input system learned of the touch screen after the finger had come down. It also shows that this is not a matter of first presses only, and that the notes the rule looks for are the ones the phone writes. The rule did not have to act, because that sitting provides for a sheet that stays (see "Somebody else holds her phone"), and the run passed.
  - *How far this is tried.* The good case on GitHub, and one cancelled press there that needed no new start. Beginning again only on a stand-in for the Mac, because no first press has been cancelled since the notes are kept: a cancelled first press, a first press that does nothing without such a note, a cancelled press after an earlier one, only a line about an unknown touch screen, notes that cannot be read, and a sitting that fails a second time.
- *Typed text that arrives incomplete.* Once, in run 52050446246: she typed the title "Night train", and the Page was saved as "N". The picture of the saved Page shows it. The next day her face opened the notebook as it should, and the run failed only when it looked for a Page of that name. The tool puts text in as key presses: the first letter, half a second of waiting, then the rest at thirty letters a second, and its own source says why: the phone tends to leave out what comes right after the first letter ([TextInputHelper.swift](https://github.com/mobile-dev-inc/Maestro/blob/cli-2.13.0/maestro-ios-xctest-runner/maestro-driver-iosUITests/Routes/Helpers/TextInputHelper.swift)). That fits what was seen. It is their explanation and not yet this project's: nothing in the log of that run says what the phone did with that typing. The app's part is not ruled out either, because the field shows what the app holds. The same eleven letters arrived whole in the eight other runs that looked for that Page.
  - *What the test does now.* After typing she looks at the field: her name, the title, the Page, the email address and the recovery words must stand there as typed before she goes on. Nothing is typed a second time, so a field that loses letters fails the run at that place and not a sitting later. After a sitting that failed, the report says what the phone noted around the last text that was typed: the tool's helper as it typed, the keyboards the simulator made for it, and what the phone's own programs wrote about a keyboard.
  - *How far this is tried.* On the stand-in for the Mac only. No rule begins a sitting again for this, because nothing shows yet whose fault it is.
- *A Mac that is busy with itself.* The third push of pull request 22 failed in its first sitting, before anything was pressed ([run 52063230641](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52063230641)). The tool needed 4 minutes and 9 seconds from the beginning of the sitting to its fourth step, looking for the row for Telugu, which is some seconds of work, and ended there without saying why. The welcome screen was complete and that row was on it.
  - *What the Mac noted.* It was the first run in which the Mac wrote down what it was doing. As that sitting began, its load was 400 over the last minute, 205 over the last five and 95 over the last quarter of an hour. The load is how many pieces of work are running or waiting for a processor, and this Mac has three. Its six busiest programs were services of the Mac and of the simulator (`mobileassetd`, `SpringBoard`, `diagnosticd` twice, `managedappdistributiond`, `diskimagesiod`), with 134% of one processor between them; nothing of the test's was among them. Seven and a half minutes later reading the phone's notes took 21 seconds, and the tool still said that reading the screen was taking longer than usual.
  - *Since when.* The step of the job that runs the journey had begun 2 minutes and 48 seconds before that note, the journey and its note-taking a little after that, and the job itself 5 minutes and 50 seconds before it, on a computer that GitHub switches on for each job. A steady load that began with that step would give about 183 and 73 for the two longer averages, less than the Mac's 205 and 95. So the Mac was most likely that busy before the journey touched it. That is a reckoning from three figures and not a measurement of the minutes before.
  - *What it explains.* A press that takes ten seconds and a sheet that comes after seventeen (the first point above) are what such a computer does. It fits the lead there: of the eight runs since ec33396 that began about three minutes after the job, four were stopped by a simulator that was too slow, three at her face and this one. Of the five that built the app first, none was. Two of those five were stopped by the second and third problems above, which the makers of the tool also put down to a busy computer; no run of ours has shown that.
  - *The rule.* Nobody uses a phone that is still starting. Before the app is put on the phone and before every sitting, the journey asks the Mac how much of its processors' time is free (`top`, four counts a second apart, the first left out) and goes on when enough was free in each of three seconds running: at least half before the app is put on the phone, and at least three tenths before every sitting. (Until 2026-12-27 it was one half there too; the last point here says why that changed.) Until then it waits: a quarter of an hour at most the first time, two minutes at most each time after, twenty minutes in all. It says what the Mac answered at first and at last and how long it waited, the result of the run carries the seconds for each step, and when the time is up the journey goes on all the same, so that a Mac that never comes to rest is still tested and the sittings say what it did. If the Mac cannot be asked, the journey says so and does not wait.
  - *How far this is tried.* On the stand-in for the Mac in eight cases: free at once; busy three times and then free; busy throughout, so that each limit and the limit for all are reached; a little more than a third free every time, which waits to its limit before the app is put on the phone and not at all before a sitting; no answer within a minute and a half; an answer with too few counts; the question fails; a sitting that fails before anything is pressed. And on GitHub's Mac, first in the run below.
  - *The first run with the wait* ([run 52067501405](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52067501405), the fourth push of pull request 22) found the app already built, the kind of run that had been stopped four times in eight, and passed. The journey waited 681 seconds before the app was put on the phone: at first none of the processors' time was free and the load was 412, at last 59 to 65 % was free. It waited 122 seconds more before the first sitting, because putting the app on the phone and opening it once had made the Mac busy again, 104 seconds before the second, and not before the third: 907 seconds in all. Then the first press of each sitting took the simulator 0.5, 0.4 and 0.3 seconds, the phone's sheet for her face was up 1.4 seconds after the app asked, the phone began to look 2.5 seconds after and saw her face 0.3 seconds later. No sitting was begun again.
  - *What the Mac was busy with while the journey waited*, by its own notes: the load rose to 533 in the second minute, was under 100 after six minutes and 53 when the wait ended, twelve minutes after the simulator had finished starting and seventeen after the job began. The busiest programs changed from note to note: the simulator's widgets and background services (calendar, news, fitness, wallet, shortcuts, suggestions), the Mac's own indexing, its software update and the service that reads the simulator's disk image. The memory was full throughout: about 0.1 of 7 GB unused, 2 to 3 GB of it compressed.
  - *What a Mac at rest answers.* Between 51 and 77 % of its processors' time free. Three programs never rest on it: the log service of the Mac, that of the simulator (`diagnosticd`, each a fifth to a half of a processor) and the simulator's service for push messages (`apsd`, a tenth to a third). So the half that has to be free is close to what this Mac can give, and a later wait can run to its two minutes without need: before the second sitting the Mac came to 51 to 52 % after 104 seconds. The load is no measure for this: it stayed between 30 and 150 while the sittings went well.
  - *Two more runs, and a lower mark before a sitting.* The run on main after pull request 22 was merged ([run 52071213629](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52071213629)) built the app first and passed. It waited 287 seconds before the app was put on the phone, because the simulator's own start is such a storm too (none of the processors' time free, a load of 234), and not at all before the first sitting (61, 63, 57 % free). Before the second and the third it waited its two minutes to the end: the Mac answered 38, 31, 51 % at first and 31, 36, 38 % at last, then 44, 78, 46 % at first and 5, 0, 0 % at last. Both sittings went as they should all the same: their first presses took the simulator 0.3 and 0.4 seconds, and the phone saw her face 0.3 seconds after it began to look. Four minutes went into waiting for a mark that these sittings did not need. The first run of pull request 23 ([run 52074368185](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52074368185)) found the app built and waited 774 seconds before it was put on the phone, 13 before the first sitting and 56 before the second, where none of the Mac's time was free at first and 71, 61, 71 % at last. So a wait between sittings has its use, and one half is more than it has to ask for. Before a sitting the mark is now three tenths. Before the app is put on the phone it is one half as before, and the limits are as they were. Three tenths is a choice made from these three runs and not a border that was measured: one sitting went well seconds after the Mac had answered 5, 0, 0 %, and the runs that a slow simulator stopped were over before this figure was kept, so nothing says yet how little is too little.
  - *The first run with the lower mark* ([run 52082504667](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52082504667), the second push of pull request 23) found the app built and passed. It waited 748 seconds before the app was put on the phone (31, 27, 15 % free at first, 71, 71, 72 % at last), and then 17, 36, 13 and 12 seconds before its four sittings, 826 in all. Each of those four waits began with the Mac under a fifth of its time free. Twice the journey went on with less than one half free in one of the three seconds (31, 44, 62 % and 37, 37, 52 %), where the old mark would have waited on. The first presses of the four sittings took the simulator 0.5, 0.4, 0.4 and 0.3 seconds, and no sitting was begun again.
  - *The run after it, and what the figure is worth* ([run 52086925215](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52086925215), the third push of pull request 23, the same code). It found the app built, waited 348 seconds before the app was put on the phone and passed, on a Mac that grew busier as the journey went on: its load was 58 as the first sitting began and between 80 and 180 from the second sitting to the end. Before the first sitting the Mac answered 66, 34, 37 % free and the journey went on at once, which the old mark would not have allowed; the first press of that sitting then took the simulator 5.5 seconds, and the sitting went well. Before the second it waited 25 seconds, to 51, 53, 54 %; a minute after the first press of that sitting the phone cancelled the second (the second problem above). Before the third it waited 79 seconds, to 32, 34, 34 %, and the first press took 1.0 second. Before the fourth the Mac answered 0, 0, 0 % at the beginning and at the end of its two minutes, the journey went on all the same, and the first press took 0.3 seconds. So the figure before a sitting says little about how that sitting will go: the slowest first press came after an answer of a third and more, and the fastest after none at all. What the five runs with a wait have in common is the long wait at the start, 5 to 13 minutes, and none of them was stopped by a slow simulator. The mark before a sitting stays at three tenths: nothing in these runs speaks for a higher one or for a lower one.

Limits that must stay visible: a simulator is not an iPhone. It has no Secure Enclave and no camera, and its Face ID is pretended by the test. Nothing is known about speed, battery or what Apple's review says. There is no Apple developer account yet, so the app has never been on a real iPhone. The Android part ran on an emulator, with the limits of stage 4.

NOT RUN: a real iPhone, a real Android phone with a service, a camera reading a code on a phone.

## Stage 15, 2026-12-26

**Requirement:** FR-060, NFR-12. **Task:** HP-024. **Decision:** ADR-027.

- **Telugu as a draft.** Everything that works without an account can be read in Telugu: setting up, Pages, goals, routines, Discover, the help numbers, recovery words, copies and deletion. She chooses it on the first screen or under Appearance and reading. Dates and lettering follow.
- **Marked as unchecked.** A line on every screen says that nobody has checked the Telugu. A release build cannot offer it until a named person has approved it; a test holds that.
- **For the reviewer:** every sentence beside its English one in [TELUGU_REVIEW.md](../02-design/TELUGU_REVIEW.md), the ones that can do harm first.

Tested in a browser at 360 and 320 pixels, also with the largest letters: set up, write, search, find help, make recovery words, lock and go back to English, with automated accessibility checks. NOT RUN: a phone, a screen reader in Telugu, a person who reads Telugu.

## Stage 14, 2026-12-26

**Requirements:** FR-026, FR-028, FR-029. **Tasks:** HP-011, HP-013. **Screens:** UI-08, UI-24.

- **Editors' desk.** An editor writes an activity or starts from one of the fourteen the app came with. Another editor goes through four checks and publishes it, sends it back or takes it down. Nobody approves their own words, a change takes it off people's phones until it is checked again, and after 180 days without a new check it disappears by itself.
- **Phone.** Once at least one activity is published, the phone shows only published ones and the date an editor checked each. The request says nothing about her: the phone reads the whole list and matches it to her interests itself. The list also works offline.
- **AI helper.** It can only suggest activities from the published list.

Limits that must stay visible: no real editor exists, so no activity has been reviewed and the app still shows its own with the words "No editor has reviewed it yet".

## Stage 13, 2026-12-26

**Requirements:** FR-022, FR-050, FR-057, FR-063; the receipts of FR-018. **Screens:** UI-16, UI-27.

- **People who help you.** She lets one adult follow one application for 30, 90 or 180 days. That person sees how far it is and nothing else: not the answers, the program or the organization. Either can end it. What they call each other stays on each phone.
- **Your plan.** Her limits, what is hers whatever the plan, a place somebody offers to pay for, and places she pays for. The payer learns only that a place is in use.
- **What you've agreed to.** Every agreement with its date and text version, where to end it, and what is still being erased.

Tested in a browser with two people against the real API and PostgreSQL, including that the helper's phone is never sent the answers, the title or the program. New database file `20261226000100_seat_in_use.sql` lets the plan name the place she uses and say whether one was offered.

Limits that must stay visible: nothing can be bought, there are no prices, and no payment provider is connected.

## Redesign, 2026-12-25

**Requirements:** FR-005, FR-023, FR-059. **Task:** HP-005 and HP-010, appearance only. **Screens:** all.

The owner asked for a better interface than the first build, then for more richness and motion, and then for something clean that everybody understands at once. The first pass had chapter covers and the edges of her Pages. The second put live marbled paper behind them; the owner found it confusing and it was never merged. What stood on that day was one plain colour for each chapter, white cards, one clear button on a screen, and one plant; the colours and the cards were replaced by the room a day later (next section), and the plant stayed. The first plant was modelled; the owner then asked for a real one with a name or number on every leaf, and for a design that women relate to their own goals. So the plants are now scans of real ones, photographed leaf by leaf, and each leaf has the number and name of a Page or a finished step. The rules are in [DESIGN_SYSTEM.md](../02-design/DESIGN_SYSTEM.md) and the technical choice is ADR-025. It covers every phone screen, the public website, the workspace and the app icon. Names of screens and buttons stayed as they were, so the existing journeys test the new look. The demo sentence at the top is shorter and still says that the tab is a demo or the person is invented.

New for her: the screen My plant, where every leaf is named, dated and opens what she did; the question "What matters most to you now?" in the set-up, which can be left open and changed, and which chooses her plant; the same choice for a goal, which grows its own plant from its steps. The notebook's second version stores what a goal is about and when it was reached. All of it stays on the phone. [Real trees](../01-product/REAL_TREES.md) for remarkable milestones are a plan with a flag that is off. The app says nothing about them.

**Checked:** contrast of every chapter in light and dark by a test, that a leaf never moves or changes its number when more are added by a test, that every leaf has its picture and that numbers do not cover each other by a test, automated accessibility checks on the main screens in light and dark, the largest text at 320 pixels wide, that the plant is at rest within five seconds and stands still with reduced motion, and a look at every main screen. **Not checked:** a physical phone, how smooth it is on an inexpensive one, TalkBack or VoiceOver with a person, and what women of different ages think of it.

## The room, 2026-12-26

**Requirements:** FR-005, FR-023, FR-059. **Task:** HP-005 and HP-010, appearance only. **Screens:** all, and the website. **Decision:** ADR-030.

The owner looked at the clean look again and found it basic, sent two sets of glass widgets to be surpassed, and found the numbered discs on the leaves not good to look at. The look is now one place: her room. Every chapter paints its wall in a deep colour, the sun falls on it through a window, her plant stands on a table in that sun, glass carries what she presses most and paper what she reads. Today, My plant, a goal, the welcome and the lock screen are the room itself; every other screen is a wall-coloured head over one sheet of paper. The website's first page is the same room and its other pages have the wall on top and paper below. A drop of water holds each leaf's number when her Pages open, then dries; the newest or the pressed leaf carries a paper label. The rules are in [DESIGN_SYSTEM.md](../02-design/DESIGN_SYSTEM.md). Names of screens and buttons stayed as they were, so the existing journeys test the new look.

**Checked:** every pair of colours of the eleven rooms by day and by night (190 pairs in `tokens.json`, and the theme tests), that the sun never lies behind words, 27 journeys of the demo and 21 of the connected app in a browser, 16 website journeys, automated accessibility checks in light and dark on the app's main screens and the website's public pages, the largest text and a 320-pixel screen, that everything is at rest within five seconds and still with reduced motion, and a look at every main screen in each state. **Not checked:** a physical phone, how smooth the glass is on an inexpensive one, a screen reader with a person, and what women of different ages think of it. **Open with the owner:** whether the drops should stay on the leaves all the time.

## A phone without a screen lock, 2026-12-27

**Screen:** UI-02 (device lock). **Threat:** TH-03. **Tasks:** HP-005, HP-010.

**What was found.** The notebook opens after the phone's own check: her face, her fingerprint or her code. HerPages has no password of its own. A phone on which none of these is set up has nobody to ask, so one press opened the notebook for whoever held the phone. That was intended. What the app said about it was not true: the closed notebook was called "locked", the button said "Unlock", and nothing, at set-up or later, told her that this phone guards nothing. Many phones have no screen lock, and many are shared. It was found by reading the code for the next iPhone test, not by a run.

**What the app does now.**

- On a phone without a screen lock, the first step of set-up says so before she writes anything, with what to do if other people can reach the phone. The closed notebook says "Your Pages are closed" and "Open my Pages", with one plain sentence: anyone holding the phone can open them, and a screen lock can be set in the phone's settings. The You tab says "Close my Pages".
- "Privacy and storage" has a new line, "How they open", on every phone: with the phone's own screen lock (face, fingerprint or code) and no password of HerPages, or with one press by anyone.
- On a phone with a screen lock the words are as they were.
- The app looks again whenever it comes to the front, because she changes this in the phone's settings and not in the app.
- It still opens. Refusing to keep a notebook on a phone without a screen lock would shut out the women whose phone has none. That was a decision for the owner. **Decided by the owner on 27 December 2026: it stays so.** A phone without a screen lock may keep her Pages, and the app says plainly that anyone holding the phone can open them (D-08).

**Corrected the same day: a phone that cannot answer.** Since the notebook was built, the app had decided whether to ask for the phone's check by one question to the phone: what is set up on you? An iPhone answers "nothing" to that question also when it could not answer it at all. In that case the notebook would have opened without a check. No run showed it. It was found by reading the source of the library that puts both questions to the phone, while the refused face of stage 16 was being explained, which is the same kind of event: the phone's own service failing to answer.

- The phone is now asked for its check every time. The notebook opens without one only when the phone refuses for the single reason that no screen lock is set up, and says the same when it is asked what is set up. On an iPhone that reason is the one Apple documents for this: the check "fails with the error passcodeNotSet if the device passcode isn't enabled" ([LAPolicy.deviceOwnerAuthentication](https://developer.apple.com/documentation/localauthentication/lapolicy/deviceownerauthentication)). On Android it is the answer the library gives when the phone's keyguard is not secure, before any question is shown.
- Every other refusal leaves the notebook locked: a cancelled question, a face it does not know, a fault of the phone, an answer the app has never heard of, and a question that could not be put at all. One of these has been seen since: in run 52059099137 the simulator gave up on its own sheet and answered with an error that the library has no name for, and the notebook stayed locked (stage 16, the third refusal).
- The decision is one small function with tests of its own (`apps/mobile/src/vault/phone-lock.ts`).
- One thing stays imprecise and does no harm: the words on the closed notebook follow the first question. Should an iPhone fail to answer it, the screen says for that moment that the phone has no screen lock although it has one. The phone then still asks for her face or code.

**Tried.** The 82 unit tests of the phone app, with the Telugu sheet written anew. The 28 walks through the browser demo, where nothing changes because the demo keeps nothing. The three screens looked at once in a browser build that was made to answer "no screen lock" and then thrown away. The Android journey is rewritten for it and runs as a check of the pull request that brought this change: the emulator has no screen lock, so set-up must warn, the closed notebook must not say "locked" or "Unlock", and "Privacy and storage" must say "With one press"; then a code is set in the phone's settings, the notebook must say "locked", stay shut and say "Still locked" when she gives up at the phone's question, open with the code, and say "With this phone's own screen lock". The iPhone simulator has a face set up for the whole journey, so it shows the locked wording, and its journey now reads "With this phone's own screen lock" under Privacy and storage.

**Tried after the correction.** The four new unit tests of the decision (86 in all): the two answers that open, every other reason either kind of phone can give, two answers that disagree, no reason, and a kind of phone the app does not know. The Android journey as above, where the emulator without a screen lock must still open with one press and the emulator with a code must stay shut when she gives up. All 22 Android steps passed with the correction ([run 52054852577](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52054852577)), and on the iPhone simulator her face opened the notebook as before.

**What could not be tried: an iPhone without a screen lock.** A sitting was written for it, on the thought that Apple's simulator has no code of its own, so that with its face taken away nothing would be set up on it. The simulator answers otherwise ([run 52054852556](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52054852556)). Its notes say that the face is gone and that no code is set ("Passcode is not set"), and all the same they count a code among the ways it can ask ("availableNonUiMechanism: MechanismPasscode"), and its answer to the app is that it can ask who is holding it. By that answer the app calls the Pages locked, which is right, and the sitting failed at its first look. A phone without a screen lock cannot be had in the simulator, so the sitting was taken out again. That an iPhone without a code refuses with "passcode not set" is what Apple documents. No run of this project has seen it.

NOT RUN: a real phone of either kind; an iPhone without a screen lock in any form. A phone that fails to answer when it is asked what is set up cannot be made to order, so the case this correction is about is tried in the unit tests only. The new Telugu sentences are a draft like the rest. Nobody who reads Telugu has checked them.

## Somebody else holds her phone, 2026-12-27

**Screen:** UI-02 (device lock). **Threat:** TH-03. **Tasks:** HP-005, HP-010. Tests only: nothing in the app changed.

**What it is for.** Every journey so far opened the notebook the way she does: with her face on the iPhone simulator, with her code on the Android emulator. A notebook that opened for everybody would have passed them all. The correction above was such a fault, found by reading and never by a run. So both journeys now try the other answer of the phone, and the notebook has to stay shut.

**On the iPhone simulator.** A new sitting between the first evening and the next day. A face the simulator does not know is in front of the phone from before the app opens, shown the same way as hers. Whoever it is presses "Unlock". The phone looks and answers on a sheet of its own that it does not know the face. They press "Cancel" on that sheet, and the lock screen has to say that her Pages are still locked. Then they leave for the home screen and come back, and nothing may have changed. The sitting after it is hers, so the same run says whether her face still opens the notebook after somebody else has tried.

- *What has to be seen.* The phone's words "Face Not Recognized" within a minute of the press, and after "Cancel" the lock screen's "Still locked" within twenty seconds. Shut means that the lock screen's title is on the screen and neither her name nor the title of her Page. That is looked for after "Cancel" and again after the way out and back. While the phone's sheet stands, the tool reads the sheet in place of the app (below), so what the app shows can be judged only when the sheet is gone.
- *What the phone has to have written.* A locked notebook stays shut also when nobody asks. So the sitting counts only if the phone's own notes say all of this: it began to look for a face; it found the face unknown; it never saw one it knows; the app was never given a yes; and the app put its question to the phone exactly once. The last is also the check that nothing asks a second time, neither a second press nor the app by itself when it is brought back. Each of these that is missing fails the run with a sentence of its own.
- *Giving up.* "Cancel" is pressed by its name. Nothing on the app's lock screen has that name, so the press cannot become a second press on "Unlock" when the sheet is not there. If the sheet still stands after the press, they leave for the home screen and come back instead, and the run says which of the two ended the question.
- *Beginning again.* In this sitting a flow that failed never begins again. It may have failed because the notebook was open, and a second try must not be able to hide that. For the same reason the two waits for words do not end the flow when they run out: the flow goes on to its end, the notebook is looked at in every step, and the journey demands the words afterwards from what the tool printed. If the phone's notes then say that nobody was asked at all, because its sheet did not come up or because it cancelled the one press on "Unlock", the sitting has shown nothing and begins again once, as the others do.
- *Found in the first draft before it ran, by reading the source of the test tool.* Maestro counts a wait from the last press and not from where the wait stands, so a wait of ten seconds that came thirteen seconds after the press would have been over at once, and the face would not have had time to come. The draft's rule for beginning again would also have begun again after a flow that failed, which is the hole described above. And the program that shows a face is now looked for after every sitting until it is gone, because a face that stayed would answer the next sitting's question.

**What the first run on GitHub's Mac showed** ([run 52074368185](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52074368185), the first push of pull request 23). The notebook stayed shut. The check was red all the same, through a fault of the test, which had been written before anybody here knew what the simulator does with a face it does not know.

- *What the phone did,* by its own notes. The app put its question to the phone once. The phone's sheet was up 1.2 s after the press on "Unlock" and its Face ID sign 1.9 s after it. Then the phone began to look, and 0.16 s later it noted that the face matched nobody. Another 0.3 s later its sheet said so: "Face Not Recognized", "Try Again", and two buttons, "Try Face ID Again" and "Cancel". The phone went on looking twice a second for the two minutes that the notes cover and noted each time that it does not know the face, from the second time on with the remark that the tries an app is allowed were used up. It never noted a face it knows. The app was told nothing in all that time: the question stays open, and the app waits under the sheet, until somebody presses one of the two buttons.
- *What stopped the run.* With that sheet up, the tool read the sheet in place of the app: its words and its two buttons, and nothing of the lock screen underneath. The test looked for the lock screen's title at that moment, did not find it, and ended there. Its picture shows the phone's sheet over the lock screen with the example plant. The first draft gave the notebook twelve seconds to open and then left for the home screen; neither came to run.
- *A mistake on the way to the correction.* The list of what the tool could read was first read only as far as the sheet's words, and the correction was written as if the buttons could not be read: it aimed the press at a place on the sheet. Reading the list to its end before the push showed both buttons by name, and the press now goes by the name.
- *What that run could not show.* What the phone writes when "Cancel" is pressed, what the app is told then, and whether the lock screen says "Still locked" after it: the run ended before any of that. Nor whether her face opens the notebook afterwards, because the sittings after this one did not run. The phone's notes gave one hint for the last: each note of a face it does not know carries a state of the face check, and in the notes that the run printed it was the same a minute and a half into the refusals as at the first. The second run showed all four (below).

**On the Android emulator.** In the step that sets a code in the phone's settings, somebody now types a wrong one first. The field of the phone's question has to hold four signs after four digits, and come back as empty as it was: the phone took the code, did not accept it, and is still asking. Her name must not be on the screen. Then they give up, the app says "Still locked", and the right code opens the notebook as before. What the phone says about a wrong code stands for three seconds only, so it is printed when it was caught, and the field is what counts.

- *The first run* ([run 52074368194](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52074368194), the same push): all twenty-two steps passed. The field could be read and did as described, and after the wrong code the phone said "Wrong PIN". Android puts its own question on a window that cannot be photographed, so the two pictures taken there came out black. The one after the wrong code is no longer taken, and neither is printed into the log.

**What the second run showed** ([run 52082504667](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52082504667) on the iPhone simulator and [run 52082504817](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52082504817) on the Android emulator, the second push of pull request 23). Both passed, and so did the two other checks.

- *The phone's part,* by its own notes. The app put its question to the phone once. The phone's sheet was up 1.0 s after the question arrived and its Face ID sign 2.5 s after it. The phone began to look, noted 0.28 s later that the face matched nobody, and 0.29 s after that its sheet said "Face Not Recognized". For thirty seconds it looked again twice a second, sixty times in all, and never noted a face it knows.
- *Giving up.* The tool read "Face Not Recognized" and pressed "Cancel" by its name. The phone noted the press on its cancel button, stopped looking, and 0.2 s later gave the app its answer: an error with the words "Canceled by user." The sheet was gone 0.4 s after that. Leaving by the home screen was not needed.
- *The app's part.* The lock screen said "Still locked. Try again when you're ready." under its title, and neither her name nor the title of her Page was on it. It was the same screen after the app had been left for the home screen and brought back, and the app had not asked the phone a second time. The three pictures of the sitting show the phone's sheet over the lock screen, and twice the lock screen with that sentence.
- *Her face afterwards.* In the next sitting the phone began to look, saw her face 0.1 s later, and the notebook opened. So on this simulator a refused face, sixty times over, does not shut her out.
- *Android.* All twenty-two steps passed again, and after the wrong code the phone again said "Wrong PIN".

**What the third run showed** ([run 52086925215](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52086925215) on the iPhone simulator, [run 52086925208](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52086925208) on the Android emulator; the third push of pull request 23, which changed words only). Both passed again, and the iPhone sitting went the other way it is built for.

- *The press on "Cancel" was lost.* The phone refused the face and its sheet said so, as in the run before. The tool pressed "Cancel", and the simulator cancelled that touch: by the phone's own notes it took the touch screen away while the finger was still down (stage 16, "A press that does nothing", has the notes). The sheet stayed.
- *The other way out.* The flow found the sheet still standing and left for the home screen. With the app gone from the screen, the phone ended its question and gave the app "Authentication canceled.", 73 seconds and 143 refused looks after it had begun. The app was brought back, the lock screen said "Still locked", neither her name nor her Page was on it, and it was the same after a second trip to the home screen. The app had asked once. The run's summary says in a sentence of its own that "Cancel" was pressed, that the sheet stayed, and that leaving the app took it away.
- *Her face afterwards.* The phone saw it 0.3 s after it began to look, and the notebook opened.
- *Android.* Twenty-two steps of twenty-two, and "Wrong PIN".

**Tried.** On GitHub as above. Before that, the iPhone sitting on the stand-in for the Mac in twenty-seven cases, sixteen of which must fail and do. The phone looks, does not know the face, "Cancel" is pressed and the lock screen says so (passes). It sees a face it knows; the app is given a yes; the phone never looks; it looks and does not note that the face is unknown; the app asks twice; the phone's notes cannot be read; the tool does not read the phone's words; the lock screen does not say "Still locked", or the tool prints no line about it (each fails with its own sentence). The press on "Cancel" leaves the sheet standing, or "Cancel" is not found (both pass by way of the home screen and say so). The sheet does not come up once (begins again, passes) and every time (fails after the one new start); the one press on "Unlock" is cancelled and nobody was asked (begins again once), the same with two presses made, and the phone never looks without such a note (both fail). The flow fails, alone, together with a cancelled press, and together with a sheet that did not come up (none begins again). The program that shows the face does not end when asked. The earlier rules for the other sittings as they were, in three cases, and the wait for the Mac in three. After the press was changed to go by the name, the eight cases that touch it were run again. The stand-in answers the way the journey expects, and since the second run it does so with the phone's own words from both runs; the first case ran once more with them. It proves the journey's own logic and nothing about the simulator: of all these cases GitHub's Mac has shown two, the first one and the one in which the press on "Cancel" leaves the sheet standing. The fifteen ways in which this sitting must fail have run on the stand-in only. Maestro itself checked the syntax of every flow.

NOT RUN: a real phone of either kind. On the simulator the face is pretended; the phone's part, asking and refusing, is its own. Nothing here says what an iPhone in her hand does after several refused faces. Apple writes that a real one wants its passcode after five faces it could not match ([About Face ID advanced technology](https://support.apple.com/102381)); this simulator refused sixty and went on offering Face ID.

## What the phone keeps for its list of open apps, 2026-12-27

**Screens:** every screen with something of hers on it. **Threat:** TH-03. **Decision:** ADR-031. **Tasks:** HP-005, HP-010.

**What was wrong.** A phone keeps a picture of every open app and shows it in its list of open apps. It takes the picture as she leaves the app. Her notebook locks when she comes back after more than a minute away and not when she leaves, so the picture is of whatever she had on the screen, and it stays in that list for as long as the app is open behind other apps, also at a time when the app itself would ask for her face or her code. Whoever holds the unlocked phone can turn to the list and read it without opening HerPages. The threat model asks for the opposite ("preview masking"), and only the screens with recovery words asked the phone for it. This was found by reading: no run had looked at that picture. The step "leaves nothing readable on the phone" could not find it either, because it looks through the app's files for her words as letters, and a picture has none.

**What both phones kept before the repair.** The journeys were first made to look and to say what they saw, with nothing changed in the app (the first two pushes of pull request 25).

- *iPhone simulator* ([run 52093939576](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52093939576)). In the first sitting she writes the Page "Night train", leaves for the home screen with it open and comes back. In that moment the simulator wrote four pictures into the app's own folder (`Library/SplashBoard/Snapshots/sceneID:com.herpages.app-default`, two whole and two smaller copies), and the Mac can open them. Each was the screen she left by 1.00, on a scale where 1 is that screen and about 0 has nothing of it. The Mac's own reader of words (Apple's Vision) read in each her title, her sentence with the made-up word, and everything else on the screen but the clock, because the phone leaves its own top line out of the picture. The two pictures the app starts with, which the phone keeps in a folder beside them, were her screen by −0.00 and 0.02, and no word was read in them.
- *Android emulator* ([run 52099687697](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52099687697), the second push). She has the Page "Night train" open and goes to the home screen, and then somebody opens the list of open apps. The picture of HerPages lay at 173,375,907,2006 of a screen 1080 by 2400. It was the screen she left by 1.00, and its middle was as uneven as her screen (32.6 against 32.4, where one flat colour has 0). The phone's own list named HerPages as the app left last, and the file it had kept of that app's picture was 111,570 bytes. In the first push the journey saw no picture at all: the first times the list is opened, the launcher lays a hint of its own over it, and while the hint is there it tells a reader of the screen about the hint alone. The journey now waits until the launcher names a picture.

**The repair** (ADR-031). The app's own start-up code does it for every screen, written there by `apps/mobile/plugins/nothing-of-hers-in-the-list-of-open-apps.js`, which stops the build when that code no longer reads as it did.

- *iPhone:* the phone takes its picture as the app's `applicationDidEnterBackground` returns. In that method the app lays the picture it starts with over each of its windows, without animation, and it takes the cover off when the app is in front again. The cover lies over the whole window, so over a dialog too. It does not come when the app is only not in front, as behind the phone's own question for her face.
- *Android 13 and later:* the app asks the phone to keep no picture of it. The phone then shows a card in one flat colour, and screenshots still work.
- *Android 12 and older* know one way only, a window that cannot be photographed at all. There the whole app is such a window from its start, and the screens with recovery words no longer switch that on and off (`src/ui/whole-app-private.ts`), because leaving such a screen would switch it off for the whole app. **On those phones a screenshot, a screen recording and screen sharing show HerPages black.** That is the owner's to reverse (ADR-031 says how, and what comes back with it).

**The check.** Both journeys leave the app with her Page open and now fail when the picture kept for the list of open apps shows it.

- *iPhone:* every picture the phone has kept since the sitting began is opened. None may be the screen she left (0.5 or more counts as that screen), and the Mac may read neither her title nor her made-up word in any. The journey also fails when the phone kept no picture in that sitting, when a kept picture cannot be opened or read, and when the Mac's reader does not find her title and her word in the picture of her own screen, because then finding none in a kept picture would say nothing. Back from the home screen the screen has to be her Page again (0.9 or more): a cover that stayed would shut her out of her own Page.
- *Android:* somebody opens the list of open apps, and the journey takes the picture of an app that has the most of itself on the screen, which is the app left last. The phone's own list of open apps has to name HerPages as that app, because the launcher gives its pictures no names. The picture must not be the screen she left (0.5 or more counts as that screen), and its middle has to be one flat colour (an unevenness below 6). The journey also fails when the launcher names no picture of an app within half a minute, and when the picture is too small to say what it shows. The file that the phone itself keeps of that picture goes into the log as it is, for whoever reads the run.

**What both phones kept after the repair.** GitHub built both apps anew for the third push of pull request 25, which was the first time the new lines in the start-up code were compiled, and ran both journeys with the check switched on.

- *iPhone simulator* ([run 52106962781](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52106962781)): all five sittings pass. She leaves for the home screen with "Night train" open, and the simulator again writes four pictures into the same folder, two whole and two smaller copies. Each is the screen she left by 0.02, and the Mac reads no word in any of them. In the picture of her own screen it read her title and her sentence with the made-up word, so its reader was working. The kept pictures are the lighter of the two pictures the app starts with: 0.02 is what that picture gave in the first look, the two whole ones have its size to the byte (84,301), and to the eye they are the plant in its pot on a pale wall, without a word. Against the darker of the two, which was the newest picture the phone had kept before the sitting, the log says −1.00, as a light and a dark version of one picture do. Back from the home screen the screen was her Page by 1.00.
- *Android emulator* ([run 52106962815](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52106962815)): all 23 steps pass. The picture of HerPages lay where it had lain in the second look, at 173,375,907,2006. It was the screen she left by 0.00, and its middle was uneven by 0.0, which is one flat colour. Her own screen was uneven by 71.5 this time, because her photo is drawn on the Page now. The phone's own list named HerPages as the app left last. The file the phone itself keeps of that picture had 10,478 bytes where it had 111,570 before, and its smaller copy 4,583 where it had 60,833. The smaller copy is in the log, and to the eye it is one flat colour, nearly white. The app was then stopped and started again, and it opened to her notebook.

**Tried.**

- Seven unit tests: which phones make the whole app a window that cannot be photographed (Android before 13, and an Android that does not say its number); what the plugin writes into the iPhone's and the Android app's start-up code, in which order, and without any animation; that it writes it once however often it runs; that the build stops when the start-up code reads differently or already holds these methods.
- `expo prebuild` on this computer (Linux): the generated `AppDelegate.swift` and `MainActivity.kt` hold the new lines where they belong. Read, not compiled: there is no Swift or Kotlin compiler here.
- The iPhone check against the stand-in for the Mac, in eight cases, once with its sentences only printed and once switched on. It passes when the phone kept only the picture the app starts with. It fails, each time with a sentence of its own, when her Page was kept (two sentences for each picture: it is the screen she left by 1.00, and her title and her word are read in it), when her title can be read in a picture that is not her screen, when nothing was kept in the sitting, when a kept picture cannot be opened, when the cover is still there as she comes back, when the reader reads nothing in the picture of her own screen, and when the reader cannot be built.
- The Android check against a made-up phone, with the function as it stands in the journey, in eight cases. It finds nothing wrong for a card in one flat colour, and it waits out the launcher's hint. It fails, with a sentence each, for a card that shows her screen (two sentences), for a card with another picture on it, when the phone's own list names another app or no app as the one left last, when that list cannot be read, and when the launcher never names a picture. Given the two real pictures of the second look, it says what that run said: her screen by 1.00.
- The arithmetic on made-up pictures: a smaller copy of her screen in a list of open apps is that screen by 1.00, a flat card by 0.00 with an unevenness of 0.0, a card with another picture by −0.05, and a card found 4 % beside its place still by 0.78.
- `pnpm typecheck`, `pnpm test` and `python3 scripts/validate_docs.py`: pass. The app has 97 unit tests in 7 files.
- Both journeys on GitHub with the repair in the apps: "What both phones kept after the repair" above.
- NOT RUN anywhere: a real phone of either kind. Android 12 or older: the emulator has Android 14, so the branch for older phones has been written and read and nothing else. Leaving the app with a dialog open: the cover lies over the whole window, which holds the dialog, but no run has shown it. The iPhone's list of open apps as a person sees it: a slow pull up from the lower edge does not open it in this simulator, so the files that the phone keeps for the list were looked at in its place. Going back into the app by its card in the Android list: the journey stops the app and starts it again.
- Not examined then: whether her last screen can be seen for a moment when she comes back after more than a minute, before the lock screen is drawn. It was examined afterwards, and it could: "Her last screen when the app is opened later" below.

## A photo that did not open on Android, 2026-12-27

**Screens:** a Page with a photo. **Decision:** ADR-032. **Task:** HP-006.

**What was wrong.** On Android a photo on a Page did not show. Where it belongs the Page said "This photo can't be opened." The photo was safe all the while: it was encrypted and kept, it went into her encrypted copy and it came back from one. The second look at the list of open apps showed the fault by chance. Its picture of her Page had that sentence where her photo should be ([run 52099687697](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52099687697)). As far as the code tells, it was so on Android since photos were built.

**Why no test saw it.** The Android journey added a photo and then looked for its "Remove" button, which is there whether or not the photo can be drawn. So "adding a photo" passed in every run listed on this page. The browser journeys look for the picture itself, and in a browser it shows. The iPhone journey adds no photo.

**The cause,** read in the sources (S35). A photo is drawn at its own shape, so the app asked React Native how large it is (`Image.getSize`). Her photos are decrypted into memory and handed to the screen from there. On Android, React Native answers that question by fetching the picture as it is stored, and that fetch knows web addresses and files and refuses a picture held in memory. The app took the refusal for a photo that cannot be opened. Drawing such a picture goes another way and works.

**The repair** (ADR-032). The app reads the width and height from the photo's own first bytes (`apps/mobile/src/features/photo-size.ts`). Every photo in a notebook is a JPEG the app drew itself, and a JPEG says how large it is. Nothing is asked of the phone, so Android, the iPhone and the browser now do the same. The photo is drawn whole in its frame, never cut. "This photo can't be opened." is said only when the file cannot be decrypted or when the phone cannot draw what was decrypted. A decrypted photo is still never written to a file.

**The check.** The photo in the emulator's gallery is now a pattern: six grey fields across and four down, each as light as a list says, and unlike itself when it is mirrored or turned upside down. After adding it, and again after a restore on a clean install from the file and the words alone, the Android journey waits for a picture that carries her description and looks at the screen. It fails when the Page says the photo cannot be opened, when the frame has not the photo's shape (within 5 %), and when what is drawn in the frame is not that pattern (0.9 or more counts as her photo, on a scale where 1 is that photo and about 0 has nothing of it).

**Tried.**

- Four unit tests of the reader: real files of both kinds of JPEG (written by Pillow); a photo that a camera stored lying on its side, in both byte orders; a small copy of the picture inside a camera's note, tables and filler bytes, which must not mislead it; and files that are cut short, are no JPEG or say nothing, for which it gives no size. Nine deliberate mistakes in the reader, one at a time, each made a test fail.
- Four full-size pictures written by two programs (Pillow and ImageMagick, ordinary and progressive, 720 by 1600 up to 1600 by 1067): the reader said what Pillow says.
- The journey's check against a made-up phone, with the function as it stands in the journey, in eight cases. It passes when her photo is drawn in its frame (1.00), also when the frame is below the screen at first. It fails when the photo is mirrored (−0.00) or upside down (−0.02), when the frame is empty (0.00), when the photo is cut into a frame of another shape, when the Page has no picture and says that the photo cannot be opened, and when it has a picture and says so all the same.
- The three browser journeys that add a photo: pass. In a browser the pattern was drawn at 380 by 253 (6 by 4) and a tall photo at 380 by 844 (720 by 1600).
- On the Android emulator, with the app built anew ([run 52106962815](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52106962815), the third push of pull request 25): after she added the pattern from the gallery, the Page drew it at 42,803,1038,1467 of a screen 1080 by 2400. That is 996 by 664, the photo's own shape, and it was the photo she chose by 1.00. After the restore on a clean install from the file and the words alone it stood at the same place and was that photo by 1.00 again. Both pictures of the screen were looked at: the pattern is on the Page, whole, and the Page does not say that a photo cannot be opened.
- NOT RUN anywhere: a photo on an iPhone, in the simulator or on a real one; a real Android phone; a real photograph from a phone's camera, which is larger than the pattern and is made smaller before it is kept.

## Her last screen when the app is opened later, 2026-12-27

**Screens:** every screen with something of hers on it. **Threat:** TH-03. **Decision:** ADR-033. **Tasks:** HP-005, HP-010.

**What was wrong.** Her notebook closes when the app comes back to the screen after more than a minute away. The app learns that it is back only after the phone has drawn it, and the phone draws what was there when she left. So whoever picks up the unlocked phone later and opens HerPages had the screen she left in front of them for a moment, before the closed notebook took its place. The section on the list of open apps named this as not examined. It was a thought from reading the code, and no run had looked.

**What the screen showed before the repair.** The Android journey filmed the screen with nothing changed in the app (the first push of pull request 27, [run 52116940569](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52116940569)). The emulator hands over every picture it puts on the screen, a quarter as wide and as high (270 by 600), and the journey compares each one with a screenshot of the screen she left.

- *The film sees her Page when it is there.* She goes to the home screen with "Night train" open and comes straight back. The last of the film's 79 pictures is the screen she left by 1.00, on a scale where 1 is that screen and about 0 has nothing of it. From the moment the app was asked for there are nine pictures of the home screen and then 41 of her Page.
- *Opened by its icon 66 seconds after she left:* 51 pictures from the moment the app was asked for. Nine are the home screen (0.11 s to 0.71 s). **Three are the screen she left, by 1.00** (0.74 s to 0.76 s). One is an empty screen (0.81 s), and 38 are the closed notebook (from 1.07 s on). The first of the three is in the log: her title, her sentence with the made-up word and her photo, as in a screenshot. So her Page stood on the screen for about 0.07 s on this emulator. That is too short to read a sentence. It can be long enough to know a photo again, and a recording of the screen keeps every picture of it.

**The repair** (ADR-033).

- *A cover.* From the moment she puts the app away with her own notebook open, one plain colour lies over all of its screens, and over a question that is open on them. It is the colour the phone itself shows while it brings the app to the screen. What the phone draws when the app comes back is then the cover. If she was away for less than a minute, the cover goes and her screen is as she left it. The cover does not come for the sample notebooks. It does not come either while she is away at something the app itself asked the phone for: the photo picker, a place for her encrypted copy, the phone's question whether the app may use the camera or remind her.
- *Her screens go before the notebook closes.* If she was away for longer, the app takes every screen of hers away at once and shows the bare wall of the room. Then it closes the notebook, and then it shows the closed notebook. Until now her screens stayed in place while the notebook was being closed. Locking by hand goes the same way.
- *Closing cannot stop halfway.* If one part of closing fails, the other parts are still closed and the app still ends at the closed notebook. Before, a failure there would have left her screens standing.
- *A question on the screen goes at once.* The phone draws a question such as "Delete this Page?" in a window of its own, and the phone used to fade that window in and out. A phone goes on fading a window after its contents were taken away, with what the window showed last, and a question can hold her words or her photo. The window now comes and goes at once. The app fades the question inside it, in over 180 ms and out over 120 ms, and not at all with reduced motion.
- *iPhone.* The app asks the phone for up to two seconds more as it leaves the screen, so that the cover is drawn before the phone stops the app. The cover for the list of open apps (ADR-031) stays as it is and lies above this one.

**The check.** The Android journey now fails when a film shows the screen she left. With "Night train" open she puts the app away, 66 seconds pass, and the app comes back to the screen. That is done four times, each a different road through the phone:

- by its icon on the home screen;
- from the list of open apps, by pressing the app's picture there;
- after the screen was dark: she lets the screen go dark with the app on it, and somebody wakes the phone. This emulator has no first screen of its own, so the app is back in the moment of waking, and this film runs from before the screen goes dark;
- by its icon, when she had left with the question "Delete this Page?" open.

Every picture of the film from the moment the app is asked for is compared with a screenshot of the screen she left and with one of the closed notebook. None may be the screen she left: 0.5 or more counts as that screen, if it is also more like it than like the closed notebook. Nor may the last picture from before that moment be it, because that picture is what the screen shows if it is lit before anything new is drawn. The step fails too when the film has no picture from that moment on, when it begins with the closed notebook, because then it began too late to say what was there before, and when it does not end with the closed notebook (0.9 or more). Before the first of the four, the film is tried on what it has to see. She comes straight back, and her Page has to be in the last picture by 0.9 or more. That also says that the cover goes when she herself comes back. For every stretch of a film the log says what was on the screen, with a picture of its beginning, and a screen of one plain colour is named by that colour.

**What the screen shows after the repair.** GitHub built both apps with the repair for the second push of pull request 27 and ran both journeys again for the third ([Android run 52131612244](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52131612244), [iPhone run 52131612246](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52131612246)). All 27 Android steps pass, and all five iPhone sittings. In none of the four films is any picture the screen she left.

- *By its icon:* 25 pictures from the moment the app was asked for. Four are the home screen. Three are a plain near-white (#FAFAFA, 0.45 s to 0.53 s), which is what this phone itself shows for an app it keeps no picture of. One is the bare wall (#5B3F8F, 0.63 s), and 17 are the closed notebook (from 0.74 s). The most any picture has of the screen she left is 0.02.
- *From the list of open apps:* 46 pictures. 25 are the home screen and the list, two are the list with the app's card in one flat colour, one is that card with the closed notebook in it, and 18 are the closed notebook. The most any has of the screen she left is 0.02.
- *After the screen was dark:* while it was dark, the phone said that the app's window had nothing drawn in it (`mHasSurface=false`), and the last picture it had put on the screen was black and 65 seconds old. From the moment of waking: one black picture (0.19 s), four of the bare wall (0.21 s to 0.33 s), and 13 of the closed notebook (from 0.58 s). The most any has of the screen she left is 0.00.
- *With the question "Delete this Page?" left open:* 27 pictures. One is the home screen, six the near-white, two the cover (#E8E3FE, 0.54 s to 0.55 s), two the bare wall, and 16 the closed notebook. The closed notebook is like the screen she left by 0.58 here, because both have a white sheet in the middle of a darker screen. That is why a picture counts as her screen only if it is also more like it than like the closed notebook, and the closed notebook is the closed notebook by 1.00.
- *She comes straight back:* her Page is there again by 1.00, after two pictures of the home screen and two of the near-white. The cover is in no picture of that film: it came and went before the phone drew anything. In the three films without a question the cover is in no picture either, and the first thing the app drew was the bare wall.
- *iPhone simulator:* this was the first time the new lines in the start-up code were compiled. The pictures the phone keeps for its list of open apps are still the picture the app starts with (0.02, no word read), and back from the home screen the screen is her Page by 1.00, so the cover goes there too.

**A fault of the check, found by its own rule.** In the run of the second push ([run 52125611471](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52125611471)) the other three films were as above, and the step for the dark screen failed: its film began with the closed notebook, so it had begun too late to say anything. The check had waited for the phone's own first screen after waking and filmed from there. This emulator has none, and the app was back in the moment of waking. The film for that way now runs from before the screen goes dark. In the film with the question, that run also had two black pictures between the cover and the wall, which the run after it did not have.

**Tried.**

- Fifteen new unit tests (112 in 10 files): when the cover comes (her own notebook open, the app away, and no sheet of the app's own asking); the order of closing, that her screens are hidden before anything closes, and that a part which fails stops neither the other parts nor the closed notebook; that the cover has the colour the phone shows while it brings the app to the screen, by day and by night, and is the last thing over all screens and in a question's window; that nothing of her screens is asked for while the notebook closes; that a question's window is opened in one place only and never faded by the phone; and what the plugin writes into the iPhone's start-up code for the two seconds, with the moment always given back.
- The 49 browser journeys: pass. They lock by hand twice, and they open and close questions throughout.
- The film check against a made-up phone, with the function as it stands in the journey, in twelve runs. For each of the three ways back it finds nothing wrong when the made-up phone shows a cover, the wall and the closed notebook, and it says that the screen she left is on the screen again when her Page is shown for 0.2 s after the cover. It fails with a sentence of its own when the phone has no first screen of its own to begin the film on, when the app never comes back to her Page for the first film, when the launcher names no picture of an app, when the film ends before the closed notebook, and when the filming gives words in place of pictures.
- The plugin's new lines, written into the start-up code of the iPhone template that Expo 57 builds from: read. Not compiled: there is no Swift compiler here.
- `pnpm typecheck`, `pnpm test` and `python3 scripts/validate_docs.py`: pass.
- The film for the dark screen, after it was changed, against the made-up phone in four runs: nothing wrong for a phone with and without a first screen of its own; the sentence about the screen she left when her Page is shown after the cover; and a sentence of its own when her Page is still the last picture on the screen as the phone wakes.
- Both journeys on GitHub with the repair in the apps: "What the screen shows after the repair" above.
- NOT RUN anywhere: a film on an iPhone, in the simulator or on a real one. The iPhone journey leaves the app with her Page open and comes straight back, and it has to find her Page again, so it tries that the cover goes. It does not stay away for a minute. On an iPhone the part of the repair that is the app's own code is the same as on Android, and the two seconds asked of the phone have been written and read and nothing else.
- NOT RUN anywhere: a real phone of either kind; Android 12 or older.
- Not examined: a phone with its animations on. The emulator's are off for these films, which also puts the app in reduced motion. With them on, a phone draws the app small and growing as it opens, and the comparison would not know her Page in that.
- Not covered by the repair: she is away for more than five minutes at something the app asked the phone for, such as the photo picker. No cover comes for that, so that the cover does not blink after every photo she picks, and when the app is back the notebook closes as it did before, with her screen drawn once. Whoever holds the phone then has had her photo picker in front of them all that time.
- Not examined: what the phone's keyboard shows by itself, such as words it suggests from what she typed.

## A Supabase project for made-up people, 2027-01-02

**Requirements:** FR-064, NFR-09. **Tasks:** HP-007, HP-026. **Decision:** ADR-028.

The owner made a Supabase project and filled in `.herpages/owner.env` on a Windows laptop (Node 24.22.1). The project is marked for made-up people only. Its keys are on that laptop and nowhere else.

**Looked first.** The project was empty: PostgreSQL 17.12, no tables outside Supabase's own schemas, no `hp` schema or logins, no people, no storage places.

**Set up.** `pnpm project:setup` applied the 21 database steps, set the passwords of the two logins, made the private place for encrypted copies and wrote the four settings files. Its check, run then and again after the try-out: 8 lines OK (settings, database, row security, both logins, tables not served from outside, signing in with a code under ES256, encrypted copies stored, read, refused to strangers and deleted), 2 lines LOOK (made-up people only; the email template has to be put in by hand), no PROBLEM.

**Tried like a user, on that laptop.** The website was built, then the API, the worker and the website ran against the project, listening on that computer only. The API answered `/health` and `/ready` and refused `/v1/me` without a sign-in. The website's first page came. A made-up adult with an `@example.com` address signed in with a code; the API gave her account, her seven capabilities and her export. She asked to delete her account (202); the API then refused her sign-in, and the worker removed it at Supabase after about 10 seconds. Left in the project by the try-out: the app's notices as an unreviewed trial version, 30 days of moderation cover, and what a deleted account keeps.

**A fault the try-out found.** `pnpm project:try` could not start: it records the words the phone app shows, and plain Node had been taught to read only ES-module TypeScript, which the app's files are not (`ERR_REQUIRE_CYCLE_MODULE`; the same on Node 22.24 and 24.22). The tests had not noticed, because they load those files through the test runner. `services/project/typescript.mjs` now teaches Node both kinds, and a test starts plain Node and reads the words. Without the repair that test fails with the error above. The try-out itself ran through the repaired way of starting, before the repair was in the repository. After the repair was merged, `pnpm project:try` itself started on that laptop in about 9 seconds; the API answered `/health` and `/ready`, the website's first page came, and it was stopped again.

**The email with the code cannot be set yet.** The project is on Supabase's Free plan and was made after 3 June 2026. Supabase lets such a project change its emails only once its own email service is connected (SOURCES S37); the dashboard says "Set up custom SMTP to edit templates". Until then the built-in email holds a link and no code, which the app cannot use. Made-up people are not held up: `pnpm project:person` prints their code. The owner decided on 2 January 2027 to leave it until real people come (D-09); an email service has to be chosen before anybody gets a code by email. The setup steps and the check's words say so now.

**Supabase's own check (Advisors), read in the dashboard on 2027-01-02.** Security: no errors, no warnings, 29 notes, all "row security on, no rule" for tables that are closed on purpose and reached only through functions. Speed: no errors; 3 warnings for two reading rules on one table (applications, policy_subjects, snapshots), which PostgreSQL joins with "or" exactly as one rule would, so nothing is gained by merging them; 48 notes for references without an index, whose parents are never deleted, and for indexes not used yet in a database one hour old. The same questions asked of a local database made from the repository's steps give the same 29 tables and the same 3, so the project is what the repository says. Nothing was changed.

NOT RUN: `pnpm project:phone` and a phone against the project (the Android tools are on the laptop, no phone was on a cable); the email with the code (the template is not put in yet, the code was read by the owner's key); anything hosted.

## The repository's own checks on Windows, 2027-01-02

**Requirements:** NFR-09, NFR-10. **Tasks:** HP-026.

Run for the first time on the owner's Windows laptop (Windows in English, Node 24.22.1, Python 3.12.9, main at 7fb6d6f). Type checks passed in all 18 packages. 329 tests passed. What did not:

- **The folder with the keys was open to every account of the computer.** The commands write it with a mode that only its owner may read, and Windows takes no notice of a mode: the folder had the rights of the drive it is on, which on a second drive let every signed-in account read and change it. Every `pnpm project:...` command now closes the folder to the account that runs it (`icacls`, inheritance off, one right), and `pnpm project:check` says under "Keys on this computer" whether anybody else can get in. Tried by hand on a scratch folder on that laptop: afterwards the folder, a file that was in it and a file written later all had that one account and no other.
- **The document check could not run**: it kept file names as Windows writes them and looked them up as Linux does. Repaired; it also reads every file as UTF-8 now.
- **Three notebook tests failed while tidying up**: Windows does not delete a file that is still open. The tests close their notebooks first.
- **Two tests of the setup commands** expected a Linux file mode and a Linux path. They now ask the question that holds on both systems.
- **Tried on that laptop before the merge** (branch at dc36966): `pnpm project:check` says "Keys on this computer: Only your own account can read the folder with the keys", and Windows lists that one account and no other on the folder and on the files in it. The notebook tests pass (17) and leave nothing behind, the two setup tests pass, the document check passes, type checks pass.
- **The Android app did not build on that laptop at first** (2027-01-02, Java 21, emulator with Android 16). Try 1, after 25 minutes: the C++ step of `react-native-screens` and `react-native-worklets` stopped with `ninja: error: manifest 'build.ninja' still dirty after 100 tries`; the longest file paths in the two build folders were 264 and 267 characters, under a repository folder of 16. Try 2, with pnpm's folder names cut from 60 to 40 characters (`virtualStoreDirMaxLength`, for everybody): those two and `expo-sqlite` built, with paths up to 248; `expo-modules-core` (259) and `react-native-reanimated` (265) failed the same way, and `react-native-gesture-handler` stood at 274. So the shorter names help and are not enough. Try 3, as Expo describes it (SOURCES S38): CMake 3.31.6, whose Ninja 1.12.1 can open long paths, given to that one build as `-Pandroid.cmakeVersion=3.31.6`. All six libraries and the app built with it in 25 minutes; the app is 64.5 MB. Long paths were already switched on in that Windows, which the SDK's usual Ninja 1.10.2 does not use. Also found there: the owner's own `JAVA_HOME` names an incomplete folder and `ANDROID_HOME` is not set; the builds were given both for their own window only. `supabase/README.md` now says what a Windows computer needs. Added to that laptop's Android SDK by the builds: NDK 27.0 and 27.1, Build-Tools 36 and CMake 3.31.6.
- **NOT RUN on Windows:** every test that needs a local PostgreSQL server (all of service-db, api and worker, seven of the project tests: 246 tests). They run on GitHub on Linux.

## Every part against the project, and signing in from the app, 2027-01-02

**Requirements:** FR-064, NFR-09, NFR-10. **Tasks:** HP-007, HP-026. **Decision:** D-09.

**A walk through every part.** `pnpm project:walk` starts the API, the worker and the website as `pnpm project:try` does and goes through 13 parts with five made-up adults, who delete their accounts at the end: signing in with a code and with a second step from an authenticator (through the sign-in service's own calls), staff work refused without the second step, an organization made and verified, a listing from draft to the public list to a visitor's report, an activity that needs a second editor, a program with an application, consent, the organization reading the answers and the database holding them unreadable, an encrypted backup with the phone's own code and its return on a new phone with the written words, a circle with a report, a decision, an appeal and a second moderator, mentoring, a check-in watched by the worker, the AI helper saying that no supplier is connected, export and plan, and deletion with the worker removing the sign-ins. Each part says OK or FAULT and the others go on. Tested here against a local PostgreSQL and the stand-in for Supabase: 13 parts without a fault, nobody and no file left behind; and with one part broken on purpose, that part named and the rest done.

**A fault found by asking the project.** The project was asked for a code for a made-up `@example.com` address the way the app asks. It answered `400 email_address_invalid` and made no sign-in. The app and the website then showed "That code is not right or is too old", at a moment when nobody has typed a code. Both now say "A code could not be sent to that address. Check the address and try again." (`not_sent` in the app; tests in `services/api` with the phone's own code, and a browser journey for the website).

**Signing in as a made-up person from the app.** Because of that refusal, and because the owner left the project's email as it is (D-09), nobody made up could get past "Send me a code" in the app or the website against this project. `pnpm project:try` now starts a go-between on port 3002 of that computer, only for a project marked for made-up people: it answers "send me a code" itself for addresses ending in `@example.com`, `.org` or `.net`, makes the code with the project's secret key as `pnpm project:person` does, says it in its window and sends no email. Every other sign-in call goes on to the project unchanged, so the project checks the code and signs the sign-in. `pnpm project:phone` builds the app to sign in through it and lets the phone or emulator reach that port. Nothing in the Supabase project changes. Tested against the stand-in, which refuses the address as the project did: the phone's own sign-in code is refused straight at the project, gets through by the go-between, a wrong code is refused by the project, another address gets no code, another key gets none, and nothing but signing in passes.

**The walk on the owner's laptop against the project** (2027-01-02, 7 minutes 26 seconds): all 13 parts OK, no fault. `pnpm project:check` afterwards: 9 lines OK, the same 2 LOOK lines (made-up people only; the email), no PROBLEM, nobody left.

**The app on an emulator against the project** (the same day; Android 16, x86_64, the release build made on that laptop, the API, worker and go-between running beside it). One made-up person, driven through the emulator's own input as a person would:

- set up the notebook and wrote one Page; the plant had its first leaf;
- "Send me a code" with an `@example.com` address: the screen said a code is on its way, the code stood in the window of `pnpm project:try`, and with it she was signed in. The project checked the code and signed the sign-in;
- backup: the app said it has to confirm that she is an adult first and cannot do that yet, which is how it is built while no age check is connected. `pnpm project:person <address> --adult` gave the made-up person that mark. Then 24 words, three of them asked back, agreement, and "Backup saved";
- Discover loaded from the service and said "Nothing is listed yet"; the API's own answer was an empty list;
- a new phone: the app's data was erased, she signed in again, opened her backup with the 24 words, and the Page was back with its words. The account then listed two phones;
- she deleted her account; her Pages stayed on the phone. Afterwards the project held no sign-in at all, and the check was as before;
- an address that is not made-up: "A code could not be sent to that address. Check the address and try again.", and no code was made.

Seen once and not followed up: the first tap on "I'm 18 or older", straight after typing the name, did not tick the box, and the second did. The emulator journey on GitHub does the same step on every run without it. The recovery words and the codes are in no picture and no report.

NOT RUN: a real phone against the project; the website's sign-in by hand in a browser against the project; fingerprint, screen reader and camera on this emulator; the backup and restore rehearsal of the database (`supabase/backup.sh`; the laptop has no PostgreSQL tools). What the go-between cannot show: Supabase sending an email with a code, which waits for an email service (D-09).

## Security round, 2026-12-26

**Requirements:** FR-055, NFR-09, NFR-18. **Task:** HP-023. Everything here ran against this repository and a service started on the same computer with invented people. Nothing was pointed at anybody else's computer.

**What was run**

- **Hostile requests against the real API and PostgreSQL** (Schemathesis 4.36, from the API contract): about 230,000 requests in three rounds, without a sign-in and with every staff role at once. Only the open addresses answered a request without a sign-in, and no request made the service fail. Who may read whose records is not something this tool can judge; the database tests and the API's own tests do that.
- **A tool that looks for ways into the database through a web address** (sqlmap 1.10 on the public list, on a form and on the header that marks a repeated request): nothing. Its one claim was the rule that a person may have three organizations waiting at a time; the same values sent by hand were treated as plain text.
- **A scan of the public website** (Wapiti 3.3, 26 pages, before and after the repairs).
- **A scan of the workspace, signed in** (Wapiti 3.3, as an invented person with every staff role), twice. The first pass found 227 pages and forms: uploads, script injection (also the kind that is stored and shown later), links that lead away, header injection and ways of asking that nobody needs were tried on all of them; database injection on 137, command injection on 126 and tricks with file names on 85 before the time allowed for each ran out. The second pass, after the repairs below, found 213 pages and forms, and every one answered as signed in: all of those checks, and database injection and command injection too, ran on all 213; tricks with file names ran on 140 before their time ran out. Nothing was found that can be used. Its one report, forms without a token against forged requests, is the next heading's last point.
- **Hostile text typed by hand** into the name of an organization and the title, organizer and conditions of a listing: every page that shows them, for the organization, the editors, the moderators and the operators, shows it as text, and no script ran.
- **Every file the iPhone app keeps, read after a sign-in and a backup** (the iPhone run does this each time): her Page, her recovery words and her sign-in must not be readable in any of them.
- **The code read by rule sets** (Semgrep 1.190 with about 2,000 rules over 519 files, njsscan), **the history searched for keys and passwords** (gitleaks over every commit: none), and **the build instructions checked** (zizmor, actionlint).
- **Supabase's own checks for a database** (splinter) on the migrations: every security check passes. Checked separately: all 59 tables have row-level security, nothing in schema `hp` can be used by the public role, and each of the 214 functions that act with more rights than their caller has a fixed search path.
- **The phone app's settings read through**: no backup of the app's files, no permission nobody planned, an encrypted store, no screenshots of the recovery words, no link from outside opens a screen.

**What it found, all repaired and covered by tests**

- The API read what was sent, and which features are switched on, before it asked who was calling. A stranger could learn which features are on and how the service answers a broken or very large body. It now asks who is calling first, everywhere except the few addresses that are open to all (the public list, the notices, the two health addresses).
- An address that was broken or far too long was answered by the framework itself: without the protective headers, and with the address repeated in the answer. It is now refused like everything else.
- The website's own program files were sent without the header that stops a browser from guessing their type, and a way of asking that nobody needs (`OPTIONS`, `PUT`, `DELETE`, `PATCH`) made the server fail instead of refusing. Both are repaired, and `X-Frame-Options` is sent for browsers that only know the older way of forbidding frames.
- A link that leaves the website is only a link when its address is a public `https` site. The database already guaranteed that; the website now checks it too.
- Two references that are emptied when a saved state of a backup or a notice goes had no index, so erasing would have become slower with every person (`20261226000600_cleaning_up_after_a_parent.sql`). A test now refuses such a reference without one.
- The encryption of single fields states the length of its check value instead of relying on the default. A weekly check could run twice at once. A test left a database server running after every run.
- An iPhone kept a copy of what the app fetched in a readable file of the app's own, its web cache, and her sign-in was in it. Whoever could read the files of her unlocked phone could have used her account until that sign-in ran out; her Pages were never in it, they stay encrypted. The iPhone run's reading of the app's files found it. The app now keeps nothing it fetches (`apps/mobile/plugins/nothing-kept-from-the-network.js`), whatever a service answers. The Android app's files were read in the same way and held nothing. The iPhone run on ec33396 read the app's files again after signing in and turning on the backup, and her sign-in was in none of them.
- A form sent to the workspace from a page of another website was refused, but only by the framework and as a failure of its own, and no test sent one. The website now refuses it itself, and a test sends the form for a new organization with a valid sign-in from three other places.

**Looked at and left as it is**

- The API answers "not found" where a stricter reading would say "not allowed this way". It gives nothing away.
- In about thirty places the API refuses values that the contract would allow, such as control characters in a name or a number beyond what a database can hold. That is the safe direction; the contract can be made as strict as the service later.
- `TRACE` makes the website's framework fail before the website's own code runs. Nothing that was sent comes back. The host in front should refuse it, and it must write `X-Forwarded-Host` itself: both are in [the hosting notes](../../supabase/README.md#hosting).
- Three tables have two reading rules each, which costs a little speed and no safety.

NOT RUN: a scan of the container images and of the built Android and iPhone apps, anything against a hosted service, and a test by somebody from outside. The outside test stays a condition for a release.

## HP-002

**Status:** implemented and repository-verified. The accidental `/project/` nesting was repaired by PR #3 without rewriting history. Fresh GitHub CI passed frozen install, typecheck, 23 executable unit tests, build, Expo compatibility/doctor, and documentation validation.

Selected foundation: Node 24 in CI, pnpm 11.27.0, Expo SDK 57-compatible React Native 0.86.3 / React 19.2.3, Next.js, Fastify, Vitest and Zod in the versions of the lockfile.

## HP-003 — encryption/key/recovery feasibility spike

**Requirements:** FR-008, FR-009, FR-014.  
**Status:** portable implementation corrected and GitHub-CI verified; **native verification pending; G2 NOT PASSED**.

`packages/vault-port` remains platform-independent. `packages/vault-native` contains the provisional native adapters and portable state/crypto logic. The mobile workspace now explicitly depends on `@herpages/vault-native`, `expo-crypto`, `expo-secure-store`, and `expo-sqlite`; Expo config resolves the SQLCipher plugin successfully in CI.

### Corrective security review

A direct review of the HP-003 code found blockers that the original Bolt test headline did not reveal. These were corrected on `fix/hp-003-security-review-2` and are documented in `docs/03-architecture/HP-003_SECURITY_REVIEW.md`:

- SQLCipher initialization originally called guarded public database methods before the key/open state existed; initialization now uses a private pre-open path, requires a 32-byte raw key, checks `cipher_version`, and touches `sqlite_master` before declaring the DB open.
- The recovery package originally embedded the same high-entropy secret needed to decrypt it; the package now contains only the encrypted envelope and the recovery secret remains user-held.
- Failed key rotation originally discarded the pending key and generated a new one on resume; failure/resume now retains the exact pending epoch key and progress.
- Secure-store unavailability is now distinguished from a legitimately missing item and fails closed.
- Test doubles are no longer exported from the production package root.
- UUID/hex/key/nonce validation is stricter before cryptographic use.
- Accidental `hp-003-transfer/` and ZIP artifacts were removed and future transfer artifacts are ignored.
- The pnpm lockfile was regenerated with the repository-pinned pnpm 11.27.0 after Bolt supplied an incompatible lockfile format.

### Current automated evidence

Latest reviewed branch CI uses a clean GitHub checkout and `pnpm install --frozen-lockfile`. It passes:

- dependency installation with pnpm 11.27.0
- TypeScript checks across all workspace projects
- `pnpm test`: **33 vault-native tests** plus 23 existing executable TypeScript tests (**56 total**)
- production build
- `npx expo install --check`
- explicit `npx expo config --json --full`
- `npx expo-doctor`
- documentation/contract validator and 10 validator regression tests

The portable tests cover AES-GCM authentication/tamper cases, recovery separation, logical key-rotation failure/resume, and injected SQLCipher initialization/fail-closed sequencing. They do **not** substitute for native evidence.

### Still NOT verified — required before G2

- native Android/iOS development/release builds
- actual SQLCipher encryption and wrong-key behavior on device
- raw DB/WAL/temp/cache inspection for plaintext
- actual Expo SecureStore behavior, including platform uninstall/reinstall and any authentication/biometric behavior adopted later
- native Expo Crypto known-answer parity
- clean-device recovery on a second installation/device
- process-death persistence and recovery during key rotation
- iOS versus Android key-storage differences
- independent professional cryptographic/security review

No real private records or child data may be used on the basis of this spike. G2 remains **NOT PASSED**.

## Next implementation work

1. **On the Supabase project for made-up people** (set up 2027-01-02; the walk and the app on an emulator passed against it, see above): an Android phone on a cable with invented people, and a rehearsal of database backup and restore. Before real people: choose an email service and put the email template in (D-09).
2. **Then the phone against that project:** build it with the three addresses above and repeat the account and backup journeys on a real phone, then applications. Circles, check-ins and the AI helper only as their reviews approach. Check-ins also need a push service first.
3. **On a real Android phone:** the emulator journey by hand, with fingerprint, on-screen keyboard, screen reader and battery.
4. **With people:** the independent security review (G2), the legal and child-safety reviews (G3, G5), Telugu wording, editors for real listings.

## Important unresolved decisions

Native crypto/recovery profile approval; legal entity/trademark/license; guardian assurance/consent implementation; processor contracts/regions; private reporting/support contacts; trained moderation; store audience strategy; paid-market validation. See the decision register and release gates.

## Interpretation

`implemented`, `portable-tested`, `native-tested`, `specialist-reviewed`, and `released` are separate states. HP-003 is currently in the first two states only.
