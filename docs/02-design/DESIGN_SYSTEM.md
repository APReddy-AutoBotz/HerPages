# HerPages design system

## 1. Identity

Brand: **HerPages**. Tagline: **An app that grows with her.** Supporting line: **Her story belongs to her.** The logo design itself is not supplied or trademark-cleared by this documentation. Do not invent a lock/seal suggesting an independent security certification.

### The idea: her room, and a plant that grows in it

HerPages promises to be an app that grows with her, so something in it does. Everything she does grows one leaf on her plant: a Page she writes, a step she finishes. A milestone and a goal she reaches also open a flower. The plant stands in her room, and that room is the whole look of the app: a wall, the sun through a window, a table, glass and paper. Nothing else decorates it, so that anybody can see at a glance where they are and what to press.

- **A wall in the colour of her chapter.** Every chapter paints the wall in one deep colour of its own, and words on it are pearl. The sun falls on the wall through a window from the right, with the shade of leaves that stand outside. At night the wall is nearly dark and the window lets in the moon. This light is the only picture behind anything. It is soft, and it never lies where words stand: beside and above words the wall is plain, as if something over the window kept the sun off. There is never a pattern, a photograph or loose decoration behind words.
- **Three materials.** The *wall* carries a few large words: a greeting, the name of a screen. *Glass* is the wall's own colour over whatever lies behind it, blurred. It carries what she presses most, in large lettering, and small names only on pills that are set into it. *Paper* carries everything that is read at length or filled in: her Pages, lists, forms, settings. A screen that is mostly for reading is a wall-coloured head with one sheet of paper under it, and the sheet has round upper corners.
- **One real plant.** The plants are photographs of scanned real ones in a clay or white pot, taken leaf by leaf in the same sun as the room, each with the shade it throws on the wall. The plant stands large on the table where she arrives: welcome, Today, My plant, a goal, the lock screen and the website. Choices and sample people have a small one. A chapter changes the wall and never the plant.
- **Every leaf says what it is.** A leaf has a number, the first thing she did being 1. The plant itself stays clean. When her Pages open, a drop of water forms on each leaf in the order she grew them, holds its number for a moment and dries. The newest leaf, or the one she presses, carries a paper label on a thread with its number and its name. On My plant, on the welcome and on the lock screen the drops stay. The same numbers and names stand in a list, so nothing depends on seeing or pressing a leaf. The number of leaves is her score, and only hers: it is never compared, ranked or shown to anybody.
- **The plant only grows.** A leaf never moves, falls or withers. It says nothing about days, gaps, streaks or a target. When a plant is full, the next leaf starts another beside it. Only if she deletes something does its leaf go, and the later numbers move up.
- **Her plant follows what matters to her.** Learning, work and money, health, making things, the people she loves and helping others each have their own plant. She says it herself when she sets up the app or later, or leaves it open. A goal can say what it is about and then grows its own plant from its steps. The app never guesses any of this from her words, and it changes nothing except the plant.
- **One clear button.** A screen has one filled button for what she most likely wants to do. On paper it has the colour of the wall. On the wall and on glass it is pearl, with the wall's colour on it. Other choices are outlined, or rows with an icon, a name and a short line.
- **Paper holds words.** One sheet or card holds one thing. Cards have a radius of 24, fields 16, and anything to press is fully round. On the table of her room, cards are sheets of paper that lie on it.
- **Two voices.** The app speaks in Anek Latin. Her name, her Pages and the space she writes in are set in Tiro Telugu, which carries both Latin and Telugu. Nothing the app says is set in her lettering except the question that invites her to write and the lines that speak for her on the welcome screen, the lock screen and the website.

Two earlier looks were given up. Live marbled paper behind the covers confused the owner and was removed. A soft sky over white cards, with a numbered disc on every leaf, was clean but the owner found it basic and the discs not good to look at; ADR-030 replaced it with the room.

Core palette preserves the agreed direction: Midnight Plum `#2C2138`, Aurora Violet `#806BF2`, Coral Glow `#FF7F86`, Pearl `#FAF8FC`, Soft Graphite `#45414B`. A violet-to-coral gradient is decorative branding, not the default text background.

**Accessibility correction:** white text on the original Aurora Violet is approximately 3.96:1, insufficient for ordinary small text under the normal-text WCAG AA criterion. The main button on paper takes the colour of the chapter's wall, with white text (at night a light colour, with plum text). All eleven rooms are tested by day and by night at 4.5:1 or more: pearl words on the wall and on the table, the button's text, the wall's colour as text on paper and on a card, and a name on a pill that is set into glass, even with the sunlit wall behind the glass. Large lettering on glass itself is tested at 3:1 against the sunlit wall. Violet `#6852C7` (`#B59BFF` in dark mode) marks keyboard focus on paper, and pearl marks it on the wall. Keep the original violet for accents/illustrations or use verified contrasting text. Source for criteria: [S11]. Ratios are calculated, not visually guessed.

### Motion

Movement shows what happened. It never asks for attention, never loops and never delays her.

| What happens | What she sees | With reduced motion |
|---|---|---|
| She opens the app | The sun comes out on the wall, the leaves outside the window move once in the air and hang still, and the glass is set down | The room is there |
| She opens the app or My plant | The plant grows leaf by leaf in about two seconds, like a film of a real one. On Today a drop forms on each leaf as it opens, shows its number and dries | The plant is there, with its label |
| She comes back from writing a Page or finishes a step | Its leaf opens, and its flower with it. A drop forms on it, shows its number and dries | It is there |
| She presses a leaf | The paper label comes down onto it, its drop shows and the other leaves step back | The same, at once |
| She presses the number of leaves on the glass | My plant opens, where every leaf has its drop | The same |
| She picks a chapter | The wall takes the new colour | It changes at once |
| She changes tab | The coloured mark slides and stretches along the bar | It moves at once |
| She opens a Page | The sheet rises | It is there |
| Somebody opens the website, or chooses a time of life there | The same film as in the app: the sun, the leaves, the plant, the drops, the glass | The room is there |

Everything that moves by itself is at rest within five seconds, so no pause button is needed (WCAG 2.2.2), and nothing is drawn afterwards.

## 2. Tokens and components

`tokens.json` is the source for semantic color and stage suggestions. Suggested structure: `brand`, `semantic.light`, `semantic.dark`, `stages`, `rooms`, `room`, `spacing`, `radii`, `typography`, `contrastPairs`. A test keeps `rooms` and `room` the same as in `packages/design-tokens`. Components consume semantic tokens, not hardcoded stage colors. Web and mobile have platform-specific components but shared token names, icons, content rules and accessibility intent.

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

These are decoration palettes. They are not pre-approved text/button combinations. Each chapter also has a **room** in `tokens.json`: the deep colour of its wall, the same wall where the sun falls on it, and a light colour for what can be pressed at night. At night the wall keeps 42 percent of its colour over near-black, and the moonlight keeps 30 percent of the day's light. `room` holds what all rooms share: pearl for words on a wall, how much of the wall's colour glass and the tab bar have, how much deeper the table is, and how far a pill is set into the wall. Words on a wall are always pearl, and paper keeps the ordinary text colours. All pairs are in `contrastPairs`, in the test of `packages/design-tokens` and in the phone app's own theme test. `plain` is for someone who has not chosen a chapter. Status colours (success, warning, danger) are the same in every chapter and are only used on paper.

Standard controls use verified semantic pairs until individual variants are tested. Color suggestions do not imply that women have an age-defined taste.

## 4. Layout and typography

Anek Latin and Anek Telugu (Ek Type) and Tiro Telugu (Tiro Typeworks) are bundled under the SIL Open Font License 1.1; origin and changes are recorded in [OWNERSHIP_AND_LICENSING.md](../07-reference/OWNERSHIP_AND_LICENSING.md). Anek Latin has no Telugu letters, so Anek Telugu takes its place for somebody who chose Telugu. Telugu letters stand on top of each other: no line is lower than 1.5 times the letter size, and headings are a little smaller because the words are long. Each weight is its own family name, because Android draws a false bold otherwise. Large lettering grows at half the rate of reading text when someone asks for larger text. Base body target 16–18 logical pixels, at least comfortable line height, with responsive scaling. Do not use tiny type to make a dense dashboard fit.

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
