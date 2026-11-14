# Schola redesign — progress

Branch: `feature/design-v2` (never `main`). Commits: `Design: <summary>`.
Scope: visual design and motion. Routes, data rules, content, flow and
navigation of WF-01 to WF-19 stay as they are; the book changes how some
screens are read, not what they contain.

## Status

| Step | State |
|------|-------|
| 1. Design direction | Done: two switchable themes, Cedar Hall (default) and Winter Quad |
| 2. Design system (tokens, components, light/dark, toggle) | Done |
| 3. Showcase pages + style reference | Done |
| 3b. Design update: campus background + glass, quick motion, book v2, home fixes | Done on sign-in, both homes, student assignments, instructor grade review; **waiting for feedback** |
| 4. Roll-out to every page (+ books where listed below) | Student screens done; instructor screens done; **waiting for feedback** |
| 5. Premium pass, step 1–2: landing page "/" + one fixed background with snow (all pages) | Done (commit "Design: single fixed background with scrolling panels"); **waiting for feedback** |
| 5. Next steps (in order) | algorithmic art + share image → charts → demo video + loop cover → presentation + poster → final review |

## Decisions (2026-11-13)

1. Two themes, Cedar Hall (default) and Winter Quad, each light and dark,
   chosen in Settings (Appearance) and the theme menu. Same layouts and
   components; tokens and photos change per theme. University crest on
   the sign-in card and at the foot of the sidebar.
2. Style reference ("Show", Dribbble): heavy capital display type for page
   titles and heroes, black-and-white campus photos tinted with the theme
   accent. The outlined hero echo was later removed (design update).
3. Design update: the snowy campus is the background of every page in
   both themes and modes; content sits on frosted glass; quick motion; the
   book as the signature interaction; welcome titles half size in normal
   case; much fainter star lattice.

## Theme system

- `src/lib/theme.ts`: `cedar | winter` × `light | dark | system` (default
  cedar + system), stored per browser (`schola-theme`, `schola-mode`).
  `THEME_SCRIPT` sets `data-theme` / `data-mode` on `<html>` before the first
  paint; `setAppearance()` cross-fades with View Transitions.
- `src/app/globals.css`: four token blocks — `:root` (Cedar light),
  `[data-mode="dark"]` (Cedar dark), `[data-theme="winter"]`,
  `[data-theme="winter"][data-mode="dark"]`; variants `dark:` and `winter:`.
- `ThemeMenu`, `AppearanceOptions` (`src/components/layout/theme-controls.tsx`);
  `ThemeSwap` renders both themes' elements and CSS shows one.

## Tokens

Colours (same set in every block, all pairs checked in
`tests/contrast.test.ts`): `background foreground card popover primary
primary-foreground secondary muted muted-foreground accent destructive
border input ring chart-1..5`, `ornament ornament-ink ornament-soft`,
status `ok|warn|danger|info` × `soft ink line`, `sidebar*` (the frosted
shell: sidebar, top bar, page headers, banners, sign-in panel).

| Token | Cedar Hall | Winter Quad |
|---|---|---|
| `--app-font-display` (page titles, heroes) | Archivo 900, capitals | same |
| `--app-font-heading` / body | Fraunces / Instrument Sans | Instrument Serif / Manrope |
| `--radius` | 0.7rem | 0.3rem |
| `--pattern` | star lattice at 3–3.5 % | none |
| `--photo-tint` | cedar ornament 38 % | terracotta 32 % |
| `--motion-rise / step / grow / reveal` | 220 / 35 / 600 / 700 ms | 240 / 40 / 700 / 800 ms |
| `--overlay` (light / dark) | 40 % / 60 % | 40 % / 60 % |
| `--glass-card` (light / dark) | 86 % / 78 % | 91 % / 78 % |
| `--glass-shell` (light / dark) | 72 % / 50 % | 81 % / 62 % |

Key colours: Cedar light page #F9F5EE, text #15271E, primary #0D5F3B,
ornament #BD7B3B; Cedar dark page #0A140F, text #F0EBE0, primary #73CA99;
Winter light page #F3F5F8, text #1B2835, primary #9A4729, ornament #D1A84B;
Winter dark page #0E1217, text #ECEFF2, primary #E78D6A.

## Background and glass

- **One background for every page** (`src/components/backdrop/campus-backdrop.tsx`,
  mounted once in the root layout, so it persists across pages): a layer
  pinned to the window (`.campus-backdrop`: `position: fixed`, full width,
  `height: 100lvh` so a phone's address bar never resizes it, `z-index: -1`).
  It never scrolls, ends, repeats or resizes; panels scroll over it. No
  `background-attachment: fixed` (iOS). The old `body::before` background
  and its `backdrop-snow-*` files are no longer used (files kept; ask before deleting).
- Layers: the photo (sharp HTML `<picture>`, AVIF/WebP, `sizes=100vw`,
  zoom 1.05) → overlay of the page colour (`--overlay` 40 % light / 60 % dark)
  → snow canvas.
- Photo: `docs/Design_images/Better_resolution_img.jpg`, **1280 × 853**, the
  largest original. Copies `campus-bg-{640,960,1280}.{avif,webp}` at quality 85
  (`python -I scripts/campus-backdrop.py`). No 1920/2560/3840: never upscaled.
  A larger original dropped in and the script re-run gives them.
- Snow: landing and sign-in = 3D points in three.js (`snow-scene.tsx`, loaded
  on demand when idle, WebGL on real hardware only; 1000 / 450 flakes, 450 / 220
  on phones; canvas pixel ratio ≤ 1.5, then 1 if frames drop, then off).
  Inside the app = 2D canvas (`snow-2d.ts`, 35–90 flakes), never three.js
  (structure test + `npm run perf` check).
- Parallax (landing 8 px, sign-in 5 px, mouse only): the photo shifts a few
  pixels (compositor transform) and the 3D camera follows, so near flakes
  move more. No per-pixel depth displacement any more (it smeared the hedges).
- Motion stops for: reduced motion, the "Falling snow" switch in the
  Appearance menu (WCAG 2.2.2), a hidden tab, a focused text field (typing
  paints at once). Reduced motion: static photo, no snow, no parallax.
- **Glass while snow falls:** `data-backdrop-live` on `<html>` → panels drop the
  blur and use `--glass-still-card` 92 % / `--glass-still-shell` 95 %
  (tested against pure black and white). Measured on this laptop (HP ProBook
  440 G8, Iris Xe): blurred panels over a moving background = 37–44 fps
  scrolling; without blur 58–60. Snow off → frosted blur as before.
- Contrast: frosted strengths tested over the photo's blurred extremes; the
  new photo's extremes (28,32,32)/(220,229,239) lie inside the tested range.
- Text never sits directly on the photo (unchanged rule).

## Landing page "/" (public; signed-in users are redirected home by the proxy)

`src/components/landing/landing-page.tsx`: sticky top bar (in flow, fades the
gap above it), transparent hero panel ("Practice built from your own courses",
title sized in rem + vw so it grows with zoom), sections For students / For
instructors / Rules it keeps (small previews built from the real Meter and
badges, labelled "Example"), closing call to sign in, footer. Hero inside
`main` (skip link lands on it). Sign-in keeps its framed lobby/quad photo.

## Measuring (new)

- `npm run perf` (`scripts/perf.ts`): LCP, CLS, INP (real clicks, typing,
  page turns), scroll fps, heap, JS, three.js presence, console errors per
  page × profile (desktop, 360 px mobile, reduced motion; "slow" 4× CPU is a
  stress run). Warms server and browser first.
- `npx tsx scripts/backdrop-check.ts`: the background stays still at top,
  middle, bottom at 1920 / 1366 / 360 px; fps scrolling down and up; screenshots.
- Results 2026-11-13: background still on all 15 page × width runs, 60 fps
  down and up with 0 long frames; perf 22 / 24 budget runs ok (2 single
  hitches, p95 17 ms); LCP 148–584 ms; INP ≤ 96 ms; CLS 0; in-app JS
  165–172 KB, landing 426 KB (three.js, lazy).
- Fixed on the way: the instructor home's weak-concept alerts linked to a
  route that does not exist (404); they now open Class insights for that
  course and section.

## Motion

- Page entry: blocks fade in with a 6 px rise, 220–240 ms, ease-out,
  stagger 35–40 ms (`#main > *`). Lists and grids (`Stack` as list,
  `Split`, `.motion-stagger`) reveal their children in turn.
- Hover/focus: `motion-lift` (1 px lift + raised shadow) on rows, link
  buttons, the theme button; visible focus rings unchanged.
- Sidebar: the highlight glides to the selected item (items are 2.75rem,
  gap 0.25rem; `translateY(n × 3rem)`, 250 ms).
- Theme switch: View Transitions cross-fade, 250 ms.
- Reduced motion: nothing moves; things fade in over 150 ms; the book fades.
- No animation package (the user allowed "motion"; not needed).

## The book (`src/components/shared/book.tsx`)

- Cover (theme accent: forest green / terracotta; title, course or set,
  details), one page per item, optional end page listing unfinished items,
  page numbers, ribbon bookmark on unfinished items, contents (jump to any
  page), Previous/Next, live announcement, focus moves to the new page.
- Wide screens (≥ 1280 px): two-page spread; turn = 3D curl (~520 ms):
  the leaving page folds up to edge-on around the spine, then the arriving
  page comes down; soft shadows on the curling and underlying pages.
  Each page is one element, never duplicated (forms stay valid).
  Narrow screens: one page, slide (~260 ms). Reduced motion: fade. Jumps
  from the contents: fade.
- Turning: drag from a page edge or corner (follows the pointer, tilts by
  where it was grabbed, snaps back before halfway, a tap turns), swipe
  from an edge on touch, wheel (sideways always; up/down only while the
  whole book is on screen, so it never traps scrolling), arrow keys /
  PageUp / PageDown (never while typing), buttons, contents.
- Inputs: only the 28 px (40 px on touch) edge strips start a drag; page
  padding is wider than the strips.
- Autosave: pages edited since they were opened are saved when they are
  left — the page's `form[data-autosave]`, else the form around the book.
- Used on: student assignments (book of assignments, one per page; open
  one → its answer book, one question per page, autosave = draft save),
  instructor grade review (one submission per page with answers, evidence,
  AI draft and the review form; autosave = "Save changes", the correction
  stays a draft). The open page survives form posts (`?page=` / `?s=`).
- Also: understanding checks and practice (answered pages + the current
  one; the next question only exists once the current one is answered),
  instructor assignments list (one assignment per page: course and section,
  deadline, worth, and once published submitted / approved / released and
  rubric state from `gradingOverview`; ribbon on drafts and on closed
  assignments with grades still to approve or release; "Review grades"
  after the deadline). The list book is full width (the create form moved
  below it) so the two-page spread can open. Not books: dashboards,
  tables, insights, settings.

## Smoke test changes (2026-11-13)

- `within` (scripts/smoke-routes.ts): checks one book page
  (`data-page-id`) only. Used by the four grade-review checks about one
  submission, since the review book shows every submission on one screen.
  The checks are as strict as before (stricter for `contains`).
- `resolveStreamedSegments` (scripts/a11y-audit.ts) now reads React's
  hexadecimal part ids (`S:a`, `S:b` …); before, parts after the ninth
  were skipped by the audit.

## Images (`public/images/campus/`, originals gitignored in docs/Design_images)

| File | Use |
|---|---|
| `lobby.webp` 365×547 | Cedar sign-in arch |
| `lobby-ceiling.webp`, `lobby-chairs.webp` 365×240 | Cedar home banners |
| `campus-snow.webp` 678×452 | Winter sign-in postcard, student banner |
| `campus-tower.webp` 365×240 | Winter instructor banner |
| `crest-mask.webp` 400×261 | University crest (CSS mask) |
| `backdrop-snow-{960,1440,1920}.{avif,webp}` | Page background, both themes |

## Pages

| WF | Screen | State |
|----|--------|-------|
| 01 | Sign in | Design update done |
| 02 | Student home | Design update done |
| 03 | Course overview and study plan | Rolled out |
| 04 | Understanding check | Rolled out (book) |
| 05 | Assessment breakdown | Rolled out |
| 06 | Adaptive practice and hints | Rolled out (book) |
| 07 | Progress and practice log | Rolled out |
| 08 | Instructor home | Design update done |
| 09 | Course setup and materials | Rolled out (tabs on glass) |
| 10 | Question review queue | Rolled out (tabs on glass) |
| 11 | Class insights | Rolled out (filter bar, gaps heading on glass) |
| 12 | Individual student profile | Rolled out (filter bar on glass) |
| 13 | Assignment creation and setup | Rolled out (assignments list as a book) |
| 14 | AI grading criteria chat | Rolled out |
| 15 | Submission grading and review | Design update done (book) |
| 16 | Grade release and feedback | Rolled out |
| 17 | Resource coverage and course chat | Rolled out (tabs on glass) |
| 18 | Student assignments and submission | Design update done (books) |
| 19 | Instructor feedback review | Rolled out |

## Resume notes

- Checks per step: `npm run typecheck`, `npm run lint`, `npm test`,
  `npm run test:db`, build + `npx next start -p 3300` +
  `SMOKE_URL=http://localhost:3300 npm run smoke` (a11y audit included) and
  `LOAD_ROUNDS=1 npm run load` (NFR-03, reference run must PASS). Stop the
  server afterwards.
- The smoke test searches raw HTML for hidden scores ("13.5"): keep
  decimals out of inline SVGs and icons (the Lucide palette icon had one).
- Books render every page in the HTML: ids inside pages must be unique
  per item (e.g. `points-<submission>-<question>`).
- "Before" screenshots: build commit `a63c509` in a separate worktree.
- Chrome here is 1280×551; narrow-width and touch checks need a person.
- 2026-11-13: port 3300 was held by a Node process (PID 3584) that could
  not be identified, so the checks ran on port 3310 (`SMOKE_URL` set to it).
