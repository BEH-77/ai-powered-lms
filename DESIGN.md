# Schola redesign — progress

Branch: `feature/design-v2` (never `main`). Commits: `Design: <summary>`.
Scope: visual design and motion only. Routes, data, content, flow and
navigation of WF-01 to WF-19 stay as they are.

## Status

| Step | State |
|------|-------|
| 1. Design direction | Done: both directions, as two switchable themes |
| 2. Design system (tokens, components, light/dark, toggle, backdrop) | Done |
| 3. Showcase pages + book prototype on one assessment | Done; waiting for review (and the style question below) |
| 4. Roll-out to every page (+ book on all assessment flows) | Waiting for Step 3 review |

## Style reference (2026-11-13)

The user asked to match a Dribbble shot ("Show" by Sava Stoic, an events
brand identity: very heavy uppercase grotesque at poster scale, kinetic
cropped type, black-and-white photography, one vivid accent). Decision:
**apply its language within both themes**, keeping each theme's colours.
Done:
- Display type, both themes: Archivo 900, width 112 %, capitals, tight
  leading (`--app-font-display`; every `<h1>` and `.display-title`). Card
  titles keep the theme serif; body text keeps the theme sans.
- Photos: black and white with the theme accent laid over in `color`
  mode (`--photo-filter`, `--photo-tint`, `--photo-tint-opacity`; cedar
  in Cedar Hall, terracotta in Winter Quad), via the `photo-treated` utility.
- Kinetic hero type: `TitleEcho`, the title as a huge outline cropped by
  the banner edge, drifting slowly (`motion-drift`, off under reduced
  motion); on the welcome banners and the sign-in panel.
- Data pages stay calm: only their title changes.
- The page backdrop keeps its colour (it sits under a 82–96 % veil).

## Decision (2026-11-13)

One shared design system with two switchable themes, **Cedar Hall**
(default) and **Winter Quad**, each with light and dark modes, selectable
in Settings and in the theme menu. Same layouts and components; only
tokens and photos change per theme. The university crest is used in the
app (sign-in card, foot of the sidebar). Later additions, folded into the
plan: the snowy campus as a page backdrop (Winter Quad), and a "book"
interaction for assessment taking, practice sessions and understanding
checks (Step 3 prototype on one assessment, then roll-out).

## How the theme system works

- `src/lib/theme.ts`: themes `cedar | winter`, modes `light | dark | system`
  (default `cedar` + `system`), stored per browser in localStorage
  (`schola-theme`, `schola-mode`). `THEME_SCRIPT` runs in `<head>` before the
  first paint and sets `data-theme` / `data-mode` on `<html>`; with
  `system` it follows the OS live. `setAppearance()` saves and repaints with
  a View Transitions cross-fade (skipped under reduced motion).
- `src/app/globals.css`: four token blocks — `:root` (Cedar light),
  `[data-mode="dark"]` (Cedar dark), `[data-theme="winter"]`,
  `[data-theme="winter"][data-mode="dark"]`. Tailwind variants `dark:` and
  `winter:` follow the attributes.
- Controls: `ThemeMenu` (top bar and sign-in page) and `AppearanceOptions`
  (Appearance card on both Settings pages), in
  `src/components/layout/theme-controls.tsx`. Native radio groups with
  unique names (`useId`).
- Per-theme elements: `ThemeSwap` renders both and CSS shows one (logo mark,
  ornament, photos). Hidden photos are lazy, so never downloaded.

## Tokens

Colours (every block defines the same set; `tests/contrast.test.ts` checks
all pairs in all four blocks): `background foreground card popover primary
primary-foreground secondary muted muted-foreground accent destructive
border input ring chart-1..5`, `ornament ornament-ink ornament-soft`,
status `ok|warn|danger|info` × `soft ink line`, `sidebar*` (also used by
the sign-in panel and the welcome banners).

Per theme, besides colours:

| Token | Cedar Hall | Winter Quad |
|---|---|---|
| `--app-font-display` (titles, heroes) | Archivo 900, capitals | Archivo 900, capitals |
| `--app-font-heading` / body | Fraunces / Instrument Sans | Instrument Serif / Manrope |
| `--photo-tint` | cedar ornament, 38 % | terracotta primary, 32 % |
| `--heading-weight`, `--heading-size-adjust` | 600, none | 400, 0.5 |
| `--radius` | 0.7rem | 0.3rem |
| `--card-shadow` / `--raised-shadow` | warm low shadow | hairlines only / soft lift |
| `--pattern` | eight-point star lattice | none |
| `--motion-rise/grow/reveal/step` | 550/900/1400/50 ms | 700/1100/1700/70 ms |
| `--motion-ease` | (0.2, 0.7, 0.2, 1) | (0.25, 0.6, 0.25, 1) |
| `--page-photo` | none | blurred snowy campus |

Key colours (hex, for reference):

| | page | card | text | muted text | primary | ornament | sidebar |
|---|---|---|---|---|---|---|---|
| Cedar light | #F9F5EE | #FFFDFA | #15271E | #675849 | #0D5F3B | #BD7B3B | #0D3223 |
| Cedar dark | #0A140F | #101E17 | #F0EBE0 | #B2B3A1 | #73CA99 | #DBA569 | #040E08 |
| Winter light | #F3F5F8 | #FFFFFF | #1B2835 | #596571 | #9A4729 | #D1A84B | #FCFDFF |
| Winter dark | #0E1217 | #151B21 | #ECEFF2 | #A2ACB7 | #E78D6A | #E2BF76 | #12171C |

## Page backdrop (Winter Quad)

`body::before`, fixed behind all content: the pre-blurred snowy campus
(`backdrop-snow-1920` 9 KB AVIF / 17 KB WebP; `-960` for phones) under a
veil of the page colour. Veil = lowest strength at which every text colour
keeps 4.5:1 against every pixel of the blurred photo (computed from the
image): Cedar 87/82 %, Winter 92/83 % (light/dark) on pages marked
`data-backdrop="vivid"` (sign-in, both homes); 96/92 %, 96/93 % elsewhere.
Enabling it for Cedar Hall too = set `--page-photo` in `:root`.

## Images

`public/images/campus/` (committed; originals in `docs/Design_images/`,
gitignored). Photos are WebP sources at native size; `next/image` serves
AVIF/WebP at the displayed width (`next.config.ts` → `images.formats`).

| File | Use |
|---|---|
| `lobby.webp` 365×547 | Cedar sign-in arch |
| `lobby-ceiling.webp` 365×240 | Cedar student home banner |
| `lobby-chairs.webp` 365×240 | Cedar instructor home banner |
| `campus-snow.webp` 678×452 | Winter sign-in postcard, student home banner |
| `campus-tower.webp` 365×240 | Winter instructor home banner |
| `crest-mask.webp` 400×261 | University crest as a CSS mask (`crest` utility) |
| `backdrop-snow-{1920,960}.{avif,webp}` | Winter page backdrop |

## Book interaction

Built: `src/components/shared/book.tsx` (client), on the student assignment
page (WF-18) for open assignments. Cover, one page per question, end page
(answered count + links to unanswered pages). Every page stays inside the
existing form, so Save draft, Submit and the hint buttons are unchanged.
Autosave on each turn calls `autosaveDraftAction` = the existing
`saveSubmission(..., { submit: false })` (a submitted assignment stays
submitted). The open page travels through form posts as `bookPage` and
comes back as `?page=` on the same route. Verified in Chrome: focus moves
to the page heading, live announcement, ribbon follows typing, arrow keys
never turn while typing, drag past halfway completes, short drag snaps
back, no 3D transform left on resting pages. Not exercised in the browser:
autosave (it would write a draft row for the seeded student), reduced
motion (cannot be emulated from here).

Roll-out notes for Step 4: understanding checks and practice sessions rate
each answer when it is submitted, and practice picks the next question
from the last answer, so their books can show answered pages and the
current page only (no future pages, no drafts in the data model). Winter
Quad light gives the cover the white brand surface; it may need its own
cover token to read as a cover.

### Original brief

Where: assessment/assignment taking, practice sessions, understanding
checks. One question per page of an open book; cover = title, course, due
date, number of questions. Turning: drag from page corners/edges (curl
follows the cursor, snaps back before halfway), swipe, wheel, arrow keys,
Next/Previous. Inputs never start a drag. Answers autosave on every turn.
Page numbers, ribbon bookmark on unanswered pages, table of contents.
CSS 3D transforms and own code only. Keyboard and screen readers work,
focus moves to the new page, reduced motion = fade. Elsewhere: no book.

## Pages

Shared components carry the new look to every page already; this table
tracks the per-page pass of Step 4.

| WF | Screen | Done |
|----|--------|------|
| 01 | Sign in | Step 3 |
| 02 | Student home | Step 3 |
| 18 | Student assignments (answer book) | Step 3 prototype |
| 03 | Course overview and study plan | |
| 04 | Understanding check | |
| 05 | Assessment breakdown | |
| 06 | Adaptive practice and hints | |
| 07 | Progress and practice log | |
| 08 | Instructor home | Step 3 |
| 09 | Course setup and materials | |
| 10 | Question review queue | |
| 11 | Class insights | |
| 12 | Individual student profile | |
| 13 | Assignment creation and setup | |
| 14 | AI grading criteria chat | |
| 15 | Submission grading and review | |
| 16 | Grade release and feedback | |
| 17 | Resource coverage and course chat | |
| 18 | Student assignments and submission | |
| 19 | Instructor feedback review | |

## Resume notes

- Checks after each step: `npm run typecheck`, `npm run lint`, `npm test`,
  `npm run test:db`, then build + `next start -p 3300` +
  `SMOKE_URL=http://localhost:3300 npm run smoke` (includes the a11y audit
  of every page). Stop the server afterwards.
- The smoke test searches raw page HTML for hidden scores such as "13.5";
  SVG coordinates can match by accident (seen with the Lucide palette icon
  and the first logo marks). Keep decimals out of inline SVGs.
- "Before" screenshots: build the last pre-redesign commit (`a63c509`) in a
  separate worktree on another port, or check it out after the redesign.
- Chrome here is 1280×551 and cannot be resized; narrow-width checks need
  a person. A signed-in Chrome cookie redirects `/sign-in` to port 3000
  (the configured site address); open pages on the test port directly.
