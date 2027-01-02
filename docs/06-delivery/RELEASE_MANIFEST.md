# Release manifest

**This is not a release.** It describes what the repository holds on 2026-12-26, for whoever continues or reviews the work. No gate from G1 to G8 has been signed. The commit is the one this file is read from; the history of `main` names the checks that passed.

## What exists

| Part | State | Runs where today |
|---|---|---|
| Phone app, private Pages | Built and tested | Android 14 emulator (installable test file from [the Android workflow](../../.github/workflows/android.yml)); Apple's iPhone simulator; a labelled demo in any browser |
| Website | Built and tested | On a developer's computer, with a throwaway database |
| API, worker, service database | Built and tested | The same |
| Sign-in and backup on the phone | Built and tested, hidden until the app is given a service address | The Android emulator, the iPhone simulator and a browser, each against the real API and a throwaway database on the same computer |
| Applications, circles, mentoring, check-ins, AI helper and the published list on the phone | Built and tested, hidden in the same way. **Check-ins have no reminders and no push messages** | The same |
| A daughter's Pages and the handover at 18 | Built and tested with made-up people, hidden in the same way. Nobody can be confirmed as a guardian yet | The same |
| Plans and paid seats | Service and phone screens, hidden in the same way. Nothing can be bought | The same |

## Switches

All switches in [feature-flags.json](../../contracts/feature-flags.json) are off except `synthetic_demo`. The API reads them from the reviewed file; no setting or page can turn one on. Five features are not supported at all: cloud AI on a child's data, live location of a child, messages between adults and children, public profiles of children, and police dispatch.

## Not connected, or a stand-in

| Integration | State | Needed from the owner |
|---|---|---|
| Hosting, database, sign-in, file storage | One Supabase project for made-up people, set up and tried from the owner's laptop on 2027-01-02; nothing is hosted. Three server images are ready and tried against a stand-in | For this project: the email template, put in by hand. For real people, after the reviews: a project of its own, its region and a domain, then the steps in [supabase/README.md](../../supabase/README.md) |
| Age and guardian checks | None, so nobody can become a confirmed adult or guardian | A provider and legal review |
| Push messages | None. The worker marks them as not sent | An approved provider |
| AI model | None. Tests use a stand-in | A provider, prices, retention terms |
| Payments and stores | None | Accounts and a price decision |
| Listings, activities | Invented and labelled as demos | Editors and real sources |

## Requirements

There are 64. "Built" means code and automated tests exist; it does not mean reviewed or released. Nothing is reviewed or released.

| Requirements | State |
|---|---|
| FR-001 to FR-008, FR-015, FR-021, FR-023 to FR-025, FR-027, FR-030, FR-032, FR-041, FR-042 | Built on the phone. FR-014's key change and FR-008's refusal are tested with stand-ins for the phone's key store |
| FR-009 to FR-013, FR-017, FR-019, FR-020 | Built in the service and on the phone, hidden. No real camera has read the code of a new phone yet |
| FR-014, FR-016, FR-053 to FR-056 | Built in the service; the phone follows its answers |
| FR-022, FR-057, FR-063 | Built in the service and on the phone, hidden. Nothing can be bought |
| FR-018 | Built in the service and on the phone, for an adult's own agreements and a guardian's for a child |
| FR-028, FR-029, FR-031, FR-033, FR-034, FR-050 to FR-052 | Built in the service and on the website |
| FR-026 | Listings and activities need a second person's approval. **No person has reviewed an activity yet**; until then the app shows its own, marked as unreviewed |
| FR-035 | No partner statistics are offered at all, so none can identify a person |
| FR-036 to FR-040, FR-043, FR-044, FR-046, FR-047 | Built in the service and on the phone, moderation and mentoring also on the website; off. The phone shares no position (FR-043) |
| FR-045, FR-048, FR-049 | Refusals and clean logs, tested |
| FR-058, FR-064 | This repository and this file |
| FR-059 | Contrast, text size, reduced motion and automated checks pass. **Nobody has used it with a screen reader** |
| FR-060 | A Telugu draft for everything that works without an account. **No person has checked it**, so a release build cannot offer it. The table for the reviewer is [TELUGU_REVIEW.md](../02-design/TELUGU_REVIEW.md) |
| FR-061 | The runbook has tried steps. **No people are assigned, there is no private reporting address and no exercise was held** |
| FR-062 | **Not done.** It needs conversations with real people |

## Evidence

| Check | Result |
|---|---|
| Unit and database tests | 556: policy 20, domain 23, phone app 82, design 10, plant 17, contracts 7, catalog 14, AI helper 48, vault 66 (native 33, core 17, copy 12, backup 4), database 161, API 73, worker 18, project set-up 17, documents validator separately |
| Browser journeys | 28 on the phone demo, 21 on the phone app with the real API and PostgreSQL, 18 on the website with the real API and PostgreSQL |
| Android | On an Android 14 emulator: fourteen steps offline, reminders included, and eight with the real API and PostgreSQL, on ec33396 ([run 52023202056](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52023202056), which keeps the installable file for 30 days) |
| iPhone | In Apple's simulator (iPhone 17, iOS 26.5), with the real API and PostgreSQL: the app opened from the home screen, then three sittings, the last one opening her backup on a new iPhone with the written words and deleting everything. After the first two, every file of the app was read for her words and her sign-in. On ec33396 ([run 52023202081](https://github.com/APReddy-AutoBotz/HerPages/actions/runs/52023202081)), in the job's second attempt; the first stopped at the simulator's pretended Face ID, see stage 16 in [STATUS.md](STATUS.md) |
| Fresh copy | A new clone with an empty package store installed, type-checked, tested and built, on 2026-12-25 |
| Many people at once | 26 questions, 40 requests at once, 20,000 invented people: 95 of 100 answers within 0.6 seconds on one computer |
| Known holes in libraries | None without a decision, [checked every week](../04-trust/DEPENDENCIES.md) |
| Setting up a project | An empty database and a stand-in for Supabase, twice in a row; three server images started on them. Once on a real Supabase project, with a made-up person who signed in and deleted her account. On 2027-01-02 on that project: every part once with five made-up people (`pnpm project:walk`, 13 parts, no fault), and the Android app on an emulator (account, encrypted backup, a new phone, the published list, deleting the account) |
| Restore | A real backup restored to a second, empty PostgreSQL server; deleted accounts stayed deleted |

**Not run:** any physical phone; any real iPhone (the simulator has no Secure Enclave, no camera, and its Face ID is pretended by the test); a screen reader with a person; a hosted database; real storage, push, payment or AI providers; load tests on hosted servers; an outside security test; an incident exercise.

## Undoing a release

Nothing is released. Later: the website and API are replaced by the previous build. Database changes only go forward, so a bad one needs a new file that repairs it, or the [restore steps](OPERATIONS_RUNBOOK.md#making-and-restoring-a-backup). An installed phone app cannot be taken back; its Pages stay readable by every newer version, and an older app refuses a newer notebook without changing it.
