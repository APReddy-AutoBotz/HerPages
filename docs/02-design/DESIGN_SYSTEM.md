# HerPages design system

## 1. Identity

Brand: **HerPages**. Tagline: **An app that grows with her.** Supporting line: **Her story belongs to her.** The logo design itself is not supplied or trademark-cleared by this documentation. Do not invent a lock/seal suggesting an independent security certification.

### The idea: her app is a book she is writing

A chapter is not a tint on a form, it is the front of her book. Every main screen opens with a full-width cover of marbled paper in the chapter's inks, and under it lie the edges of her Pages. Help alone keeps a plain, quiet cover.

- **Marbled paper** is what HerPages is remembered by. Bookbinders have made it for four hundred years by floating ink on water and combing it. Each of the ten chapters has one traditional pattern and six inks (`packages/marble`), and the paper is painted live, so it is ink and not a picture of ink. Every Page she writes falls onto it as a drop and the pattern makes room, so no two books look alike. Only the number of a Page in the book and whether it is a milestone decide where its drop falls and how it looks. Nothing about the words can be read from it. The newest twelve are shown.
- **Glass** is used for one thing: to let words stand on moving ink. It bends the ink at its rim and melts it in the middle, and a sheet of the cover's colour over it is as thin as that chapter's inks allow while every word keeps at least 4.5:1. The thickness is worked out by `glassOver`, not chosen by eye, and tested for every ink of every chapter in light and dark. The tab bar is frosted for the same reason, because pages pass under it. Glass is not used for cards, lists or forms. Those are paper.
- **Page edges** are the part she can touch. to remember HerPages by. There is one sheet for each Page, a coloured one for a milestone, and three blank ones waiting. The stack only gets thicker. It never shows gaps, days, streaks or a target. A new sheet slides in once, when she comes back from writing it. With reduced motion it is simply there. On Today and in My Pages a finger run along the edges makes the sheets stand out and names the Page under it, and a press opens that Page. The welcome screen, the lock screen and the website show the edge of a whole life, ten bundles each marbled in its own chapter's paper.
- **Two voices.** The app speaks in Anek Latin. Her name, her Pages and the space she writes in are set in Tiro Telugu, which carries both Latin and Telugu. Nothing the app says is set in her lettering except the question that invites her to write and the lines that speak for her on the welcome, lock and website covers.
- **Paper is square, controls are round.** Anything with corners is something to read or write on. Anything round can be pressed. A place to type is a line on paper, not a frame.
- **Her margin.** A day, a time or a number of minutes stands in one narrow column on the left, and words stand on the right. Today, My Pages and Discover share that column.
- **Everything else stays quiet.** Controls are ink, not a brand colour, so they suit every chapter. Lists are lines on paper, not boxes.

Core palette preserves the agreed direction: Midnight Plum `#2C2138`, Aurora Violet `#806BF2`, Coral Glow `#FF7F86`, Pearl `#FAF8FC`, Soft Graphite `#45414B`. A violet-to-coral gradient is decorative branding, not the default text background.

**Accessibility correction:** white text on the original Aurora Violet is approximately 3.96:1, insufficient for ordinary small text under the normal-text WCAG AA criterion. Controls are Midnight Plum with white text, approximately 15.2:1 (Pearl-tinted `#F3EFF7` with plum text in dark mode), because one ink suits all ten covers and a violet button did not. Violet `#6852C7` (`#B59BFF` in dark mode) marks keyboard focus. Keep the original violet for accents/illustrations or use verified contrasting text. Source for criteria: [S11]. Ratios are calculated, not visually guessed.

### Motion

Movement shows what happened. It never asks for attention, never loops and never delays her.

| What happens | What she sees | With reduced motion |
|---|---|---|
| A cover comes into view | The ink drifts and comes to rest within five seconds | Still |
| She draws a finger over the ink | It is combed along and slowly lets go | Nothing |
| She comes back from writing a Page | Its drop lands on the cover and its sheet slides into the stack | Both are there |
| She picks a chapter | The new paper spreads from where the choice was made and pushes the old one off | It changes at once |
| The book is opened or locked | The front board swings on its spine, 1.1 seconds to open and half a second to close. It takes no touches | No board |
| She starts or opens a Page | A sheet comes up and lies flat | It is there |
| She changes tab | The mark runs along the bar like a drop | It moves at once |

Ink that moved by itself for longer than five seconds would need a pause button (WCAG 2.2.2) and would cost battery, so nothing is drawn once it rests. A device that needs more than 100 milliseconds for a picture three times running, or cannot paint at all, gets still paper made by the same shader. Everything works the same there.

## 2. Tokens and components

`tokens.json` is the source for semantic color and stage suggestions. Suggested structure: `brand`, `semantic.light`, `semantic.dark`, `stages`, `covers`, `spacing`, `radii`, `typography`, `contrastPairs`. Components consume semantic tokens, not hardcoded stage colors. Web and mobile have platform-specific components but shared token names, icons, content rules and accessibility intent.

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

These are decoration palettes. They are not pre-approved text/button combinations. Each chapter also has a **cover** in `tokens.json`: a cover colour, the only colour that may be written on it, a deeper pair for dark mode, and a `mark` for ribbons and milestones that stands out from that cover. All 22 cover pairs are in `contrastPairs` and in the phone app's own theme test. `plain` is the cover for someone who has not chosen a chapter.

Standard controls use verified semantic pairs until individual variants are tested. Color suggestions do not imply that women have an age-defined taste.

## 4. Layout and typography

Anek Latin (Ek Type) and Tiro Telugu (Tiro Typeworks) are bundled under the SIL Open Font License 1.1; origin and changes are recorded in [OWNERSHIP_AND_LICENSING.md](../07-reference/OWNERSHIP_AND_LICENSING.md). Anek Latin has no Telugu letters, so Telugu in the app's own text falls back to the phone's font until Anek Telugu joins it with the reviewed translation. Each weight is its own family name, because Android draws a false bold otherwise. Large lettering grows at half the rate of reading text when someone asks for larger text. Base body target 16–18 logical pixels, at least comfortable line height, with responsive scaling. Do not use tiny type to make a dense dashboard fit.

An 8-unit spacing rhythm with 4-unit exceptions keeps layouts coherent. Paper has a radius of 3 and controls are fully round. Never automatically shrink controls or text as a user grows up.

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
