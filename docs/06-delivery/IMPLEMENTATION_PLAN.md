# Implementation plan

**Written:** 2026-12-25. **Owner instruction:** implement continuously; the owner's approval is not required for merges or pull-request reviews. That instruction covers engineering merges. It does not replace the specialist evidence that [RELEASE_GATES.md](RELEASE_GATES.md) requires before a gated feature is switched on.

## Where the project really stood on 2026-12-25

| Finding | Action |
|---|---|
| `main` held four nested copies of the whole project (820 of its 973 files) | Removed. Every file was compared by content hash first |
| HP-004 (lifecycle and capability rules) existed only inside those copies | Recovered into `packages/` |
| CI had failed on `main` since 2026-09-17 because `pnpm-lock.yaml` was replaced by an older format | Last working lockfile restored |
| `.env.example` had been deleted and an npm lockfile added | Restored and removed respectively |
| HP-004 let a minor into the personal vault when only the adult gate (G2) was open, and let a 17-year-old marked `adult` act as a guardian | Fixed, with regression tests |
| Mobile and web apps were single placeholder screens; the API had only `/health` | Built in the stages below |
| The owner's local folder equals commit `e2efe9e` exactly | Nothing to recover from it |

## Principles for the build

1. **One real vault implementation.** Page, goal, routine and search logic is written once against the `VaultDatabase` port. It runs on SQLCipher on a phone and on SQLite in automated tests.
2. **The browser build is a demo.** It keeps synthetic data in memory only, is labelled as a demo on every screen, and loses everything on reload. It never writes private content to browser storage.
3. **Build gated features switched off.** Code, tests and abuse cases can be ready before a gate; the server flag stays off until the named reviewer signs.
4. **Test as a user.** Each stage adds end-to-end journeys that click through the running product, not only unit tests.
5. **Honest states.** Specified, implemented, tested, reviewed and released are recorded separately in [STATUS.md](STATUS.md).

## Stages

| Stage | Tasks | Delivers | Proof |
|---|---|---|---|
| 0 Repair | HP-002, HP-004 | One clean project, green CI, recovered rules | CI |
| 1 Private Pages | HP-005, HP-010, HP-024 | Onboarding, create/edit/search/delete Pages, storage labels, ten chapters, dark mode, large text, simple navigation | Repository tests on SQLite; browser journeys |
| 2 Growth and Discover | HP-012, HP-013, HP-020 | Interests, goals, activities, routines, opportunity matching with reasons, external handoff, offline help | Matching and recurrence tests; browser journeys |
| 3 Own your data | HP-006 | Encrypted archive, recovery key with proof step, restore, scoped deletion, encrypted media | Tamper, wrong-key and clean-restore tests |
| 4 Real Android evidence | HP-003 | Android build and journeys on an emulator; inspection of database files for plaintext | CI artifacts from the emulator run |
| 5 Service | HP-007, HP-011, HP-014, HP-015 | PostgreSQL schema with row-level security, consent and withdrawal, relationships, catalog workflow, deletion jobs, outbox worker | Negative authorization tests against real PostgreSQL |
| 6 Backup and independence | HP-008, HP-009 | Snapshot protocol with conflict checks, device revocation, adulthood transfer, scoped delegation | Protocol tests with two devices |
| 7 Web | HP-011, HP-016 | Public site and catalog, editorial console, organization workspace | Playwright journeys, cross-tenant tests |
| 8 Gated, off by default | HP-017, HP-018, HP-019, HP-021, HP-022 | AI gateway, adult groups with moderation, mentor programs, safety sessions, entitlements | Abuse and denial suites; flags remain off |
| 9 Handover | HP-023, HP-026 | Runbooks, redacted logging, release manifest, clean-room setup check | Fresh-clone run |
| 10 The phone meets the service | HP-007, HP-008 | Sign-in, account and backup screens, hidden without a service address | Journeys with two phones against the real API and PostgreSQL |
| 11 The other phone screens | HP-016 to HP-019, HP-021 | Programs, published listings, AI helper, check-ins, circles and mentoring on the phone, hidden in the same way | The same, with two people at once |
| 12 A new phone by its code | HP-008 | The code on the new phone, the camera on the trusted one | Two phones in a browser with an invented camera |
| 13 People and plans | HP-009, HP-014, HP-022 | People who help her, plan and paid places, what she agreed to, on the phone | Journeys with two people |
| 14 Reviewed activities | HP-011, HP-013 | Activities written and approved at the editors' desk, read by the phone | Database tests and a website journey |
| 15 Telugu | HP-024 | A language choice and a draft for the critical texts, labelled as unchecked | Tests for missing texts and for layout |
| 16 Phones that meet the service | HP-003, HP-008 | The connected app on an Android emulator; the first run on an iPhone simulator | CI runs |
| 17 Ready for Supabase | HP-007, HP-026 | One command that sets up a project, one that checks it, packages to host | The commands run against an empty database |
| 18 A daughter's Pages | HP-007, HP-009 | A guardian's request, a separate notebook for each child, and the handover at 18, all switched off | Journeys with a guardian and a young adult |
| 19 Hardening | HP-023 | Load, dependency and security checks; a person's walk through everything | Written results and fixes |

Stages 12 to 18 are the owner's instruction of 2026-12-26: finish everything that does not need the Supabase project, so that connecting it is a short, written step. What needs an answer from the owner is collected and not guessed. Stages that turn out to need a specialist or a provider stop at the switch.

HP-025 (customer research) needs real conversations with people and cannot be completed by code.

## What code cannot finish

| Needed | Why | Gate |
|---|---|---|
| Independent cryptography review and real-device recovery test | Automated tests and emulators do not replace either | G2 |
| Legal and safeguarding review, assurance provider | Required before any real child's data | G3 |
| Hosting region, processor contracts, editors for real listings | Nothing is hosted and all listings are labelled demos | G4 |
| Trained moderators | Community must not open unstaffed | G5 |
| Approved AI provider and evaluation sign-off | Off until then | G6 |
| Legal entity, store accounts, brand clearance, licence | Owner decisions O-01, O-08, O-09 | G8 |

## Working rules

Each stage is one or more pull requests. A pull request merges only when CI is green. If a check fails, the cause is fixed; the check is not removed.
