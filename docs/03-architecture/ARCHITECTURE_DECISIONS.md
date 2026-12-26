# Architecture decision records

All ADRs below are **proposed baseline decisions** pending implementation evidence. Record an ADR change rather than silently contradicting these choices.

## ADR-001 — Native local-first vault

**Context:** intimate records, long life span, offline need and the user's preference for phone-local data. **Decision:** React Native/Expo native encrypted vault; separate connected cloud. **Alternatives:** cloud-only database, web-only PWA, native Swift/Kotlin. **Consequences:** stronger data minimization, harder recovery and native testing; web v1 cannot display the private vault. **Revisit:** only after an independently reviewed browser key/threat model or verified native incompatibility.

## ADR-002 — Data classes instead of one synchronized user database

**Decision:** distinguish local private, optional ciphertext, service-private and intentionally connected data. **Consequence:** clear feature boundaries; no generic server diary search or cloud profiling. **Tradeoff:** encrypted data cannot be moderated or searched centrally. **Revisit:** requires explicit user-facing privacy change, not an implementation shortcut.

## ADR-003 — Encryption provider and recovery are gated

**Decision:** standard audited primitives behind native interfaces; no bespoke algorithm or email-password-derived vault key. Initial encryption implementation depends on a compatibility/recovery spike. **Consequence:** no immediate 'zero knowledge' marketing; specialist review budget required. **Revisit:** if platform support changes, migrate formats using tested versioned archives.

## ADR-004 — Versioned snapshots before live multi-device sync

**Decision:** immutable encrypted backups with single active writer and explicit conflict handling. **Alternatives:** CRDT per item, plaintext database replication, last-write-wins object overwrite. **Consequence:** useful recoverability without pretending conflict-free sharing; live collaboration deferred. **Revisit:** when users demonstrate a frequent multi-writer need and a reviewed protocol exists.

## ADR-005 — Theme separate from authority

**Decision:** grouped visual chapters, user choice, independent server policy for age/relationships/capabilities. **Consequence:** age 18 can look like Horizon while having adult rights; an older woman can use any palette. **Revisit:** jurisdictional boundaries may vary, never merge with theme logic.

## ADR-006 — Modular monolith and durable outbox

**Decision:** one TypeScript API codebase with worker, Postgres, standard adapters. **Alternatives:** many microservices, serverless functions for every workflow. **Consequence:** easier authorization and operations; isolate modules in code. **Revisit:** measured isolation/scaling need and a team able to operate more services.

## ADR-007 — Local explicit matching; AI optional

**Decision:** local rule-based recommendations over published catalog and intentional interests. No hidden activity inference. Cloud AI is adult-only, per-request selected disclosure and disabled until reviewed. **Consequence:** limited personalization but stronger transparency and lower costs. **Revisit:** only with lawful purpose, user comprehension and measured usefulness; child review remains separate.

## ADR-008 — Community is not an encrypted vault extension

**Decision:** connected community content is server-readable for moderation and separately consented; no open minor social network initially. **Consequence:** cannot claim the whole application is E2EE; moderation must be staffed. **Revisit:** encryption of messaging requires a new abuse/reporting architecture; does not remove safeguarding responsibilities.

## ADR-009 — Safety resources before location sessions

**Decision:** verified offline official resources and dialer handoff first. No police integration or response-time promise. Adult trusted-contact sessions deferred; minor location disabled. **Consequence:** smaller honest safety feature, no covert tracking. **Revisit:** only after formal integration, operational and legal evidence.

## ADR-010 — No data-sale or child-advertising model

**Decision:** test subscription and purpose-limited organization workflows, not audience monetization. **Consequence:** disciplined cost management and slower growth may be necessary. **Revisit:** any business-model change needs owner, privacy and safeguarding review; it cannot repurpose historical data silently.

## ADR-011 — Public repository, private operations

**Decision:** publish architecture/specifications/synthetic fixtures; keep secrets, research records, identity evidence, user data and security reports outside Git. **Consequence:** documentation transparency is not source-license permission or a security guarantee. **Revisit:** licensing remains owner decision.

## ADR-012 — Build-tool independence

**Decision:** standard repo, documented contracts, no hidden builder-only business rules. Bolt capacity is spent on coherent vertical slices and reusable design; Codex resumes using task IDs, tests and status. **Consequence:** feature breadth never substitutes for migration/native feasibility. **Revisit:** alternate tools must still satisfy clean-room setup and ownership requirements.

## ADR-013 — HP-003 crypto profile (PROVISIONAL — independent review required)

**Context:** HP-003 spike needed to prove the native encryption/key/recovery model is feasible on Expo SDK 57. **Decision:** AES-256-GCM via expo-crypto with 96-bit CSPRNG nonces; canonical AAD binding vault_id, object_id, key_epoch, format_version, purpose; high-entropy generated recovery secret (no KDF); expo-sqlite with SQLCipher (`useSQLCipher: true`, PRAGMA key before access); expo-secure-store for bootstrap/wrapping secret. No custom primitives. Fail-closed on unavailable secure storage — no plaintext fallback. **Alternatives:** react-native-keychain (not needed yet), PBKDF2/Argon2 KDF (not needed — recovery secret is high-entropy), web crypto substitute (not valid for native vault). **Consequences:** portable logic tested with 37 Vitest tests; native behavior NOT verified on device; G2 NOT passed. **Revisit:** after independent crypto/security review and native device tests pass. See `docs/03-architecture/HP-003_SPIKE_FINDINGS.md` for full details.

## ADR-014 — One vault implementation, and a browser demo that forgets

**Context:** Pages, goals and routines need the same rules on a phone, in tests and in a demo anyone can open. **Decision:** `packages/vault-core` holds all private-data logic against the `VaultDatabase` port. SQLCipher implements the port on phones, Node's SQLite in tests, and in-memory `sql.js` 1.17.0 in the browser demo. The demo is labelled on every screen and writes nothing to browser storage. **Alternatives:** a separate web data layer (two sets of rules to keep equal), encrypted IndexedDB (a browser cannot protect the key, ADR-001). **Consequences:** browser journeys exercise the real rules but say nothing about native encryption. **Revisit:** if a private web client is ever proposed.

## ADR-015 — Recovery secret written as 24 words

**Context:** people of every age must copy a 256-bit secret onto paper and type it back. HP-003 used 64 hexadecimal characters. **Decision:** show the same 256 bits as 24 BIP-39 English words using `@scure/bip39` 2.5.0. The words are an encoding with a checksum; no cryptographic primitive changes. The words are shown once, never stored, and three of them are asked for before any copy can be made. **Alternatives:** hexadecimal (hard to copy without error), a password chosen by the person (weak), a printed QR code (needs a camera and a printer). **Consequences:** the words are English; a person who does not read English copies them letter by letter. **Revisit:** at the cryptographic review, and when Telugu users have tried it.

## ADR-016 — Changes to service data go through database functions

**Context:** row-level security decides which rows a person sees, but consent, publication and deletion are multi-step rules that must hold even if the API has a mistake. **Decision:** all service tables live in schema `hp`, outside Supabase's automatic data API. The API's login can read through row-level security and call named functions; it has no insert, update or delete on any table. Each function re-checks authority, changes state, writes the audit line and queues the event in one transaction. The API verifies the sign-in token (`jose` 6.3.1), applies feature switches and validates input, using `pg` 8.23.1 directly. **Alternatives:** the Supabase client with a service-role key (one key that bypasses every rule), rules only in TypeScript (one missed check is a leak), an ORM (hides the statements a reviewer has to read). **Consequences:** more SQL, tested on a real PostgreSQL on every change; portable to any PostgreSQL. The database trusts the API to state who is signed in, so the API's password is as sensitive as an administrator's. **Revisit:** if the API process itself must not be trusted with identity, pass the signed token to the database and verify it there.

## ADR-017 — A sign-in is judged by when the person last proved who they are

**Context:** a lost phone can keep refreshing its token, so checking only the token's issue time would let it back in after "sign out everywhere". **Decision:** compare the time of the last real sign-in recorded in the token (`amr`, ignoring refreshes) with the account's cut-off time, on every request. The same time is used to require a recent sign-in for export, deletion, member changes and phone revocation. **Alternatives:** calling the sign-in provider's administrator API from the API (needs the secret key there), short tokens only (leaves a window). **Consequences:** the person signs in again on their remaining phones too. **Revisit:** if the provider stops including `amr`; such tokens already count as very old.

## ADR-018 — Encrypted backup, phone approval and proof of phone

**Context:** a backup has to survive a lost phone while the service, and anyone who takes it over, can read nothing and cannot slip in a phone of their own. **Decision:**

- *Backup:* the saved-file format, cut into pieces, with each photo's encrypted file stored once and shared by later backups. An index encrypted with the vault key holds the order, the file hashes and the backup number, so a swapped, missing or relabeled backup is refused.
- *Another phone:* the new phone shows a code with its public key and a random 32-byte secret. The trusted phone reads it from the screen and seals the vault key with HPKE (RFC 9180: X25519, HKDF-SHA256, AES-256-GCM) in its pre-shared-key mode, bound to the vault, key number and phone. The service never sees the secret, so it can neither substitute its own key nor invent a vault key. Libraries: `hpke` 1.1.10 with `@panva/hpke-noble` 1.1.9.
- *No other phone:* the phone derives an Ed25519 key from the 24 words with HKDF-SHA256 and signs a statement naming the vault and the phone. The service holds only the public half. The words never leave the phone.
- *First phone:* a phone is trusted at once only while the account has no backup and no trusted phone, because there is nothing it could reach yet.
- *New words:* the key number follows the phone and may jump, since words can be replaced several times without a connection. The phone announces new words before it locks anything with them.
- *On the phone:* the sign-in is kept inside the encrypted notebook, so it is locked and deleted with it. Backup is agreed to separately, and the agreement names the fingerprint of the exact words on the screen; when the service expects other words, the app asks for an update instead.
- *Every backup request* carries a one-time signature in the format of RFC 9449 (DPoP) made with the phone's own Ed25519 key, so a stolen sign-in token alone reaches no backup.
- *Storage:* any S3-compatible private bucket, reached with ten-minute links made with `aws4fetch` 1.0.20. The service reads every file back and hashes it before it calls a backup finished.

**Alternatives:** approving a phone by comparing short codes (needs a protocol of our own), signing in alone (the service could add a phone), live synchronization (ADR-004). **Consequences:** changing the recovery words changes the vault key, and every other phone has to be approved again. A phone that is offline or was lost keeps what it already had. **Revisit:** at the independent cryptographic review, which has not happened; nothing here may hold real private data before it.

## ADR-019 — The website is a thin server in front of the API, and work needs a second step

**Context:** organizations and editors act for other people. A stolen laptop session or an injected script must not be able to publish a listing or read an application. **Decision:** `apps/web` renders on its server and calls the same API as the phone. The sign-in tokens live in `HttpOnly`, `Secure` cookies limited to `/work` and never reach a script in the page. Every page has a content security policy with a fresh nonce and loads nothing from another site. All organization, editor and applicant routes in the API require a sign-in with two steps (`aal2`: the emailed code and an authenticator app), whatever the website does. Forms are server actions, so reading, reporting and working do not depend on scripts having loaded. Nothing from the API is cached by the website, because a listing that was taken down has to disappear at once. The website names the visitor it asks for with a shared `WEBSITE_KEY`, so limits count visitors and not the website; nobody without the key can do that. **Alternatives:** a browser app holding tokens (readable by any injected script), a separate web backend with its own rules (two sets to keep equal), passkeys only (an authenticator app works on any phone). **Consequences:** the build uses webpack, because Turbopack cannot yet map the `.js` imports of the shared packages to their TypeScript source. Losing the authenticator needs an administrator. **Revisit:** when the public list needs a cache, use one that is emptied by the publish and take-down events.

## ADR-020 — Connected features fail closed, and the AI helper sees only what she approved

**Context:** circles, mentoring, check-ins and cloud AI are the places where a mistake can hurt somebody, and none of them has had its specialist review. **Decision:**

- *People:* members meet only in moderated circles under a chosen name. There are no private messages. Mentoring is the same circle with two members, so there is one set of rules for reporting, blocking and evidence. Writing depends on a duty roster with at least two moderators, checked by the database at every post.
- *Moderation:* a case shows its evidence only to the moderator who took it, each look is recorded, and the moderator who decided cannot decide the appeal.
- *Check-ins:* the last answer is due at the end she chose, and a missing one is told like any other. Contacts are HerPages accounts who agreed, not phone numbers. Positions are sealed on her phone for each contact's phone; the service passes them on unread.
- *AI:* the gateway accepts two purposes. For a listing it takes an identifier and one of three fixed questions, and builds the text from the published record. For a goal it takes up to 200 characters and a few fixed limits. A preview returns the exact text, the supplier and what it keeps, with a fingerprint that the request has to repeat. Age, agreement, allowance and budget are settled in the database before sending, and a repeated request is never sent twice. The answer is thrown away whole if it has the wrong shape, a number or date the listing does not state, a link, contact details, a claimed action, advice of a professional kind or a remark on her looks, age or role. Only the purpose, the outcome code and the cost are kept.
- *Money:* a separate database role records payments. The API cannot use it.

**Alternatives:** direct messages with filters (the documents exclude them), a general chat box (cannot be shown and checked in advance), text messages to contacts (cost, no proof of agreement), a supplier's own library in the API (ties the rules to one supplier). **Consequences:** the helper refuses some good answers and some harmless goals. A word list is not a safety system. Supplier, prices and the retention sentence are configuration that the owner has to approve and a small adapter has to supply. **Revisit:** at gates G5, G6 and G7, with the evaluation run against the real supplier.

## ADR-021 — Whoever is on duty can stop, and only the owner can start

**Context:** something can go wrong at night, when the owner is not there, and a powerful administrator page is itself a risk. **Decision:** the operations role sees counts and has two stop buttons. Starting again, locking an account, giving a role and restoring a backup are database steps for the owner, listed in the runbook and run by automated tests. There is no emergency access to private Pages, because the service has none to give. **Alternatives:** a full administrator console (one stolen sign-in would control everything), a second person's approval for stopping (slow when it matters). **Consequences:** the owner needs somebody who can run a database command. A locked person cannot answer a running check-in, so the runbook asks to look for one first.

## ADR-022 — The app carries its own lettering

**Context:** system fonts look different on every phone, and many Android phones have no serif with Telugu letters, so her own words could not have a voice of their own. **Decision:** five font files are built into the phone app with `expo-font`, which was already installed as a part of Expo, and four smaller ones are served by the website from its own address. Nothing is fetched from a font service. The browser demo waits up to three seconds for them and then shows the system's letters. **Alternatives:** system fonts (no control over Telugu), a font service (tells another company who is reading). **Consequences:** the phone app grows by about 0.75 MB. A new weight is a new file. **Revisit:** when Telugu is reviewed, add Anek Telugu for the app's own text.

## ADR-023 — The covers are painted by one shader

**Superseded by ADR-024 on the same day and never released.** Live marbled paper, painted through `expo-gl` and a browser canvas, stood behind the covers. The owner found it confusing. The shader, its still pictures and `expo-gl` were removed. `expo-blur` stays for the frosted tab bar on iOS and from Android 12; before that the bar is nearly solid, because older phones would blur on the processor.

## ADR-024 — Her plant is put together from rendered pictures

**Superseded by ADR-025 on the same day.** The first plant was modelled by hand and put together from 52 rendered pictures of single leaves, a flower and pots. The owner found it fine but not real.

## ADR-025 — Her plant is a scanned real plant, photographed leaf by leaf

**Context:** the owner asked for a plant that looks real and comes from public sources, and for a number or name on every leaf. A photograph of a plant cannot grow a leaf at a time. **Decision:** six plants are put together from three-dimensional scans of real ones published by Poly Haven under CC0. `packages/plant/model/grow.py` takes each scan apart, sorts its leaves from the soil upwards and photographs the plant with one leaf more each time. `layers.py` keeps the pot and, for each leaf, only what that leaf adds, shade included, and works out where its number goes. Laid on top of each other these small pictures give the photograph again. `packages/plant` says which leaves there are and where they stand; the phone app and the website both use it, and neither needs a library for graphics. **Alternatives:** ordinary photographs from Wikimedia Commons (one stage of growth each, different light, a credit on every screen), live 3D (several megabytes, drains the battery, fails on inexpensive phones). **Consequences:** a plant has between 13 and 24 leaves, and then the next one starts. The pot no longer takes the colour of the chapter. New plants need Blender and a scan whose leaves are separate. Nothing is fetched while the app runs.

**Stored data:** the second version of the notebook adds what a goal is about and when it was reached. Older notebooks are brought up to date when they are opened; for a goal that was already done, the last change counts as the day it was reached. An older app refuses the newer notebook without changing it.

## ADR-026 — The code on a new phone is read by the camera, on the phone

**Context:** ADR-018 lets a trusted phone approve a new one by reading a code from its screen. The code holds 140 characters, too many to type, and sending it by message would let somebody swap it on the way. **Decision:** the new phone shows it as a QR code (`uqr`, drawn with `react-native-svg`) for five minutes on a screen that cannot be captured. The trusted phone reads it with `expo-camera`, asks "Is this your own new phone?" and only then passes the key on. Camera access is asked for at that moment and used for nothing else. On Android the reader is Google's ML Kit, which works on the phone but would report its use to Google; a build plugin leaves out the parts that send those reports, and CI reads the finished app to see that they stay out. The browser build uses `jsqr` instead, because the browser part of `expo-camera` fetches its reader from another company. **Alternatives:** typing or pasting the code (mistakes, and a way to swap it), the scanner of Google Play services (missing on some phones, its own privacy terms), only the 24 words (they stay as the other way). **Consequences:** the Android app asks for the camera permission and grows by the reader. A phone without a camera uses the words. **Revisit:** at the cryptographic review.

## ADR-027 — Telugu lies over the English text and is offered only while the app is a preview

**Context:** NFR-12 asks for a person's review before Telugu is switched on, and nobody has reviewed it yet. Without a draft there is nothing to review and no way to test layout. **Decision:** `te.ts` has the same shape as `en.ts`; the type checker refuses a missing sentence. `copy` looks each sentence up when it is read, so a change of language needs no restart. The draft is offered only while `PREVIEW` is true, with a line on every screen that nobody has checked it. `TELUGU_CHECKED` opens it for a release, and a test holds both rules. The table for the reviewer is made from the code, so it cannot differ from what the app says.

**What stays English:** account, backup and Online with HerPages, because the exact words of an agreement are recorded by their fingerprint and a second language needs its own record. Listings, activities and sample people are content, not interface. **Known limits:** the language is kept in the notebook, so after a restart the lock screen is English until she unlocks. The app does not switch by the phone's language while the text is a draft.

## ADR-028 — A project is set up by commands that can be repeated, and trying out gated parts happens on one computer only

**Context:** the owner will bring a Supabase project, and setting it up by hand means some twenty steps where a mistake is not visible, such as a public bucket or a secret key in the wrong place. The owner also wants to try everything, while the hosted API must have no setting that switches on a gated part. **Decision:** `services/project` holds the commands. `setup` applies the database steps in the same list that the Supabase command line keeps, gives the logins passwords as SCRAM verifiers so that the password never reaches a database log, makes the private bucket and writes one settings file for each part. `check` tries what HerPages needs with a made-up sign-in and a made-up file and removes both. `try` starts its own copy of the API with the reviewed gates open: it is not part of the hosted program, listens on this computer only and refuses a project that is not marked for made-up people. It leaves notices signed "nobody: made-up people only", and `check` then refuses the project for real people. Services are packaged as three container images without settings. **Alternatives:** instructions only (mistakes stay hidden), a setting for trial mode in the API (somebody would set it on the real one), the Supabase management interface (needs a token to the owner's whole account). **Consequences:** the owner still makes the storage key, the email texts and the email service by hand. The database certificate is part of the repository and has to be replaced before April 2031. **Revisit:** when a hosting place is chosen.

## ADR-029 — A child has a notebook of her own, and at 18 she restores first and accepts last

**Context:** a guardian may write for a child on their own phone. The child's Pages must never mix with the guardian's private ones (FR-019), and must become hers at 18 without the guardian keeping access or anybody losing the Pages (FR-020). **Decision:** every child gets a separate SQLCipher file with its own random name, key and photo folder. The list of children is kept inside the guardian's encrypted notebook, so nobody can see from the outside whose files they are. Only one notebook is open at a time, and a line says whose. The server decides the birthday; when it says she is an adult, the guardian's phone no longer opens her notebook. At the handover the young adult's phone shows the same kind of code as a new phone (ADR-026) and the guardian's phone seals the key for it. A narrow database rule lets her phone read the offered backup before she accepts. She restores it, checks that it opens and only then accepts, which ends the guardian's right on the server. After that she is asked for recovery words of her own, and no new backup is made before she has them, because the guardian knows the old ones. **Alternatives:** a label on each Page in one file (one mistake shows everything), accepting before restoring (a lost connection could leave nobody with a key), a server that re-encrypts (it would have to read the Pages). **Consequences:** the guardian may still hold an old copy or the notebook on the old phone; the app tells her so. A daughter whose guardian does not cooperate cannot read the old Pages, because the server has no key; she starts her own and the guardian's right ends all the same. **Revisit:** when a guardian check provider and the legal review exist.
