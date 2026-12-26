# HerPages design system

## 1. Identity

Brand: **HerPages**. Tagline: **An app that grows with her.** Supporting line: **Her story belongs to her.** The logo design itself is not supplied or trademark-cleared by this documentation. Do not invent a lock/seal suggesting an independent security certification.

### The idea: a plant that grows with her

HerPages promises to be an app that grows with her, so something in it does. Everything she does grows one leaf on her plant: a Page she writes, a step she finishes. A milestone and a goal she reaches also open a flower. It is the one picture in the app. Everything around it is plain, so that anybody can see at a glance where they are and what to press.

- **One plain colour.** The top of a screen has the soft colour of her chapter, its *sky*, and it melts into the page. There is never a pattern, a picture or loose decoration behind words.
- **One real plant.** The plants are photographs of scanned real ones in a clay or white pot, taken leaf by leaf. The plant appears large where she arrives: welcome, Today, My plant, the lock screen and the website. Goals, choices and sample people have a small one. A chapter changes the colours of the screen and never the plant.
- **Every leaf says what it is.** It has a number, the first thing she did being 1, and the newest or the pressed one shows its name on a small sign. The same numbers and names stand in a list, so nothing depends on seeing or pressing a leaf. The number of leaves is her score, and only hers: it is never compared, ranked or shown to anybody.
- **The plant only grows.** A leaf never moves, falls or withers. It says nothing about days, gaps, streaks or a target. When a plant is full, the next leaf starts another beside it. Only if she deletes something does its leaf go, and the later numbers move up.
- **Her plant follows what matters to her.** Learning, work and money, health, making things, the people she loves and helping others each have their own plant. She says it herself when she sets up the app or later, or leaves it open. A goal can say what it is about and then grows its own plant from its steps. The app never guesses any of this from her words, and it changes nothing except the plant.
- **One clear button.** A screen has one filled button, in the chapter's strong colour, for what she most likely wants to do. Other choices are outlined, or rows with an icon, a name and a short line.
- **White cards hold words.** One card holds one thing. Cards have a radius of 24, fields 16, and anything to press is fully round.
- **Glass is used once.** The floating tab bar is frosted, because pages pass under it. It is solid enough that nothing beneath it can be read through it.
- **Two voices.** The app speaks in Anek Latin. Her name, her Pages and the space she writes in are set in Tiro Telugu, which carries both Latin and Telugu. Nothing the app says is set in her lettering except the question that invites her to write and the lines that speak for her on the welcome screen, the lock screen and the website.

An earlier version put live marbled paper behind the covers. The owner found it confusing, and it was removed.

Core palette preserves the agreed direction: Midnight Plum `#2C2138`, Aurora Violet `#806BF2`, Coral Glow `#FF7F86`, Pearl `#FAF8FC`, Soft Graphite `#45414B`. A violet-to-coral gradient is decorative branding, not the default text background.

**Accessibility correction:** white text on the original Aurora Violet is approximately 3.96:1, insufficient for ordinary small text under the normal-text WCAG AA criterion. The main button takes the strong colour of the chapter, with white text (plum text on a light colour in dark mode). All eleven colours are tested at 4.5:1 or more, with the button's text on them and as text on the sky, the cards and the page. Violet `#6852C7` (`#B59BFF` in dark mode) marks keyboard focus. Keep the original violet for accents/illustrations or use verified contrasting text. Source for criteria: [S11]. Ratios are calculated, not visually guessed.

### Motion

Movement shows what happened. It never asks for attention, never loops and never delays her.

| What happens | What she sees | With reduced motion |
|---|---|---|
| She opens the app or My plant | The plant grows leaf by leaf in under three seconds, like a film of a real one, and is still | It is there |
| She comes back from writing a Page or finishes a step | Its leaf opens, and its flower with it | It is there |
| She presses a leaf | Its name appears on a sign above it | The same |
| She picks a chapter | The new colour washes in | It changes at once |
| She changes tab | The coloured mark slides and stretches along the bar | It moves at once |
| She opens a Page | The sheet rises | It is there |

Everything that moves by itself is at rest within five seconds, so no pause button is needed (WCAG 2.2.2), and nothing is drawn afterwards.

## 2. Tokens and components

`tokens.json` is the source for semantic color and stage suggestions. Suggested structure: `brand`, `semantic.light`, `semantic.dark`, `stages`, `skies`, `spacing`, `radii`, `typography`, `contrastPairs`. Components consume semantic tokens, not hardcoded stage colors. Web and mobile have platform-specific components but shared token names, icons, content rules and accessibility intent.

Stable semantics: primary action, secondary action, foreground, muted foreground, surface, raised surface, border, focus, success, warning, danger. An emergency or error does not become green because a user selects a mint theme. Each status includes text and an icon.

## 3. Life-stage palettes

| Chapter | Accent 1 | Accent 2 | Warm accent | Surface | Character |
|---|---|---|---|---|---|
| First Pages | `#C9C4FF` | `#A9E4DC` | `#FFD6B8` | `#FFFCF7` | Warm, layered, parent-friendly |
| Wonder | `#8586FF` | `#89E5CA` | `#FFC96B` | `#F9FAFF` | Curious and energetic |
| Bloom | `#A997FF` | `#72D8C3` | `#FF9A82` | `#FBFAFE` | Creative and self-directed |
| Aura | `#A980F8` | `#A8D8EA` | `#D9869E` | `#FBF9FD` | Expressive and editorial |
| Horizon | `#6657E8` | `#19B6A5` | `#FF766D` | `#FAF8FC` | Ambitious, clear, energetic |
| Rise | `#4E4BC8` | `#27A99A` | `#E77C76` | `#FAF8F4` | Independent and purposeful |
| Momentum | `#267F7D` | `#8B6C9E` | `#C9796F` | `#FAF7F2` | Focused and warm |
| Rooted | `#4B324B` | `#81977D` | `#B26F78` | `#F7F3EC` | Confident and grounded |
| Flourish | `#245D70` | `#9A80B8` | `#D49B76` | `#FBF8F2` | Renewed energy, not a retirement palette |
| Evergreen | `#285F52` | `#B29BC7` | `#C09A63` | `#FAF8F1` | Clear, calm and active |

These are decoration palettes. They are not pre-approved text/button combinations. Each chapter also has a **sky** in `tokens.json`: the soft colour at the top of a screen and the strong colour of what can be pressed, with a deeper and a lighter pair for dark mode. Words on a sky are always in the ordinary text colours. All pairs are in `contrastPairs` and in the phone app's own theme test. `plain` is for someone who has not chosen a chapter. Status colours (success, warning, danger) are the same in every chapter.

Standard controls use verified semantic pairs until individual variants are tested. Color suggestions do not imply that women have an age-defined taste.

## 4. Layout and typography

Anek Latin and Anek Telugu (Ek Type) and Tiro Telugu (Tiro Typeworks) are bundled under the SIL Open Font License 1.1; origin and changes are recorded in [OWNERSHIP_AND_LICENSING.md](../07-reference/OWNERSHIP_AND_LICENSING.md). Anek Latin has no Telugu letters, so Anek Telugu takes its place for somebody who chose Telugu. Telugu letters stand on top of each other: no line is lower than 1.45 times the letter size, and headings are a little smaller because the words are long. Each weight is its own family name, because Android draws a false bold otherwise. Large lettering grows at half the rate of reading text when someone asks for larger text. Base body target 16–18 logical pixels, at least comfortable line height, with responsive scaling. Do not use tiny type to make a dense dashboard fit.

An 8-unit spacing rhythm with 4-unit exceptions keeps layouts coherent. Cards have a radius of 24, fields 16, and controls are fully round. Never automatically shrink controls or text as a user grows up.

Suggested mobile tabs: **Today, My Pages, Discover, Help, You**. Community is a separately gated entry, not an empty tab for children. Guardian context visibly states whose collection is open. Do not expose a child's name on the locked screen.

## 5. State design

Every critical component specifies loading, empty, offline, disabled, denied, expired, failed, retrying and success states. Page-save status: `Saving locally`, `Saved on this device`, `Backup pending`, `Backed up`, `Backup failed`. Do not collapse them into a green tick.

Privacy chips use text: **On this device**, **Encrypted backup**, **Shared with selected people**, **Community-visible**, **Sent for AI processing**. Explain that the last two have different privacy from the vault. A shield icon alone is insufficient.

## 6. Age transitions and choice

No automatic midnight palette interpolation. Offer a preview at an appropriate moment, with Keep, Try or Choose another style. Color interpolation can accidentally fail contrast and should not be used for active controls. An animated transition is decorative, interruptible and disabled under reduced motion. User theme selection persists across age changes; policy transitions occur independently.

Women entering at 50+ can choose any theme. A simplified navigation mode is available to everyone. No assumed cognitive decline or compulsory caregiver connection. Meaningful older-adult content includes learning, entrepreneurship, sport, art, volunteering, mentoring and chosen storytelling.

## 7. Accessibility acceptance

Target WCAG 2.2 AA for web plus native accessibility testing. Normal text contrast at least 4.5:1; large text at least 3:1 where the criterion applies; meaningful component boundaries/focus indicators at least 3:1. Product target touch areas: 48 logical pixels on mobile, larger where useful; do not describe that target as a universal WCAG requirement. [S11]

Test VoiceOver and TalkBack, keyboard-only web, 200% text scaling, screen magnification, color-vision simulations and reduced motion. Date pickers and chip filters need accessible names/roles. Errors identify the field and remediation without relying on red. Password/recovery flows permit assistive technology and do not force inaccessible puzzles.

## 8. Content tone

Warm without infantilizing. 'What would you like to try?' rather than 'You are falling behind.' 'Only on this device; create a backup to protect against loss' rather than '100% safe forever.' Avoid beauty, marriage or academic-rank assumptions. No guilt messages to parents or shame streaks for children.

## 9. Review artifacts

Each delivered screen needs light/dark, large text, empty/error/offline variants and age-context examples. Screenshots use synthetic people. Design approval does not approve child-data processing, encryption or safe public launch.
