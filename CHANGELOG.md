# Changelog

## Unreleased

- Repaired the repository, recovered HP-004 and built Pages, goals, routines, activities, Discover, Help, the encrypted copy and recovery words (stages 0 to 3).
- Added the service database, API and worker, all switched off and not hosted (stage 5). Added encrypted backup, adding and removing phones, handover at 18 and delegated help, also switched off (stage 6). The API contract gained the routes for accounts, relationships, organizations, programs, applications, export and phones.
- Replaced the web shell with the public website, the organization workspace and the editors' desk, with two-step sign-in (stage 7). The API contract gained listing reports, re-checks, a single workspace listing and the `SECOND_STEP_REQUIRED` answer.
- Added adult circles with moderation and appeals, mentoring programs, check-ins with trusted people, plans with paid seats, and an AI gateway with no supplier connected (stage 8). All are switched off. `POST /v1/ai/requests` changed: it no longer accepts free text of up to 12,000 characters, and it needs the approval that the new `POST /v1/ai/previews` returns.
- Added the operations page, the owner's account lock, backup and restore scripts with an automated rehearsal, concrete runbook steps, a release manifest and routine reminders on the phone (stage 9).
- Added the account and backup screens on the phone, hidden until there is a service address (stage 10). In the API contract, `GET /v1/me` now returns `assurance_reference` and `POST /v1/vaults` accepts `key_epoch`. The capabilities gained `vault_backup`.
- Added the phone screens for programs, the AI helper, check-ins, circles, mentoring and the published list, hidden in the same way (stage 11). A missed last check-in now tells the people she chose; until now it told nobody. In the API contract, programs, applications and mentorships name the organization, and `check_in_due` is null after the last answer.
- Redesigned the phone app and the website around one idea, a plant that grows with her: one leaf for every Page and a flower for a milestone. One plain colour for each chapter, white cards, one clear button on a screen, a frosted tab bar, her own lettering and a new app icon. Everything rests within five seconds and is still with reduced motion. No permission or API changed.
- Made the plant a real one: six scanned plants, photographed leaf by leaf. A finished step is a leaf too and a reached goal a flower. Every leaf has a number and a name, on the plant and in a list on the new screen My plant. She can say what matters to her, and what a goal is about, and gets the plant that goes with it. The notebook moved to its second version for this; an older app refuses to open it and changes nothing. Added a plan for planting real trees with partners, and the flag `real_trees`, which is off.
- A new phone can be opened with the other phone: it shows a code, the trusted phone reads it with the camera and asks before it passes the key on (stage 12). The Android app asks for the camera at that moment only. Nothing in the API changed.
- Added three phone screens: people who help you, your plan, and what you've agreed to (stage 13). In the API contract, `GET /v1/delegations` names the application to the person who shared it, and `GET /v1/plan` gives `seat_id` and whether a seat was `offered`.
- Activities go through the editors' desk: written by one editor, checked by another, checked again within 180 days (stage 14). The phone shows only checked ones as soon as there is one. The API contract gained `GET /v1/catalog/activities` and the routes under `/v1/editorial/activities`.
- Added Telugu as a draft that no person has checked, for everything that works without an account (stage 15). Preview builds offer it with a line that says so; a release cannot until it is approved.
- `pnpm project:setup`, `project:check`, `project:person`, `project:try` and `project:phone` set up and try out a Supabase project (stage 17). A `Dockerfile` builds the API, the worker and the website. The built API starts again. A database on another computer needs `DATABASE_CA`.

## 1.0 documentation baseline — 2026-09-16

Added HerPages product charter/PRD, lifelong visual chapters and independent authority model, modern accessible design tokens, screen/user journeys, architecture and stack decisions, local/service data model, API and JSON contracts, privacy/encryption/recovery/consent/safeguarding specifications, AI boundaries, source research, commercial validation plan, delivery backlog, test specifications, operations/cost/risk registers, Bolt-to-Codex handover and repository validation tooling.

Corrected earlier brainstorming assumptions about DPDP phased commencement, secure-device key limitations, revocation of historical copies, cloud AI disclosure, police response guarantees and unvalidated market claims.

This is not an application release. No production service, private data, live child accounts, paid integrations or security certification is included.
