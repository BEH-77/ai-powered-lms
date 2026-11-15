# Schola redesign — progress

## Premium pass v3 (branch `feature/design-v3`, started 2026-11-15)

Goal: a distinctive, editorial-academic look that does not read as AI-made.
Routes, data, wireframe content and functionality unchanged. CSS-only motion
(no `motion` package, user's decision 2026-11-15). Fonts self-hosted through
`next/font`, licence must allow web use.

| Step | State |
|------|-------|
| 0. Skill inventory | Done, plan approved |
| 1. Design audit | Done: critique below, proposals approved |
| 2. Refined design system | Done (tokens, motion, shared components; see "Design system v3") |
| 3. Showcase (landing, sign-in, both homes) | Not started |
| 4. Roll-out by group | Not started |

**Skills used** (`~/.claude/skills`): ui-libraries-no-ai-look (critique lens;
restyle radius, colour, type; one standout moment per page), glassmorphism
(edge light, depth, grain, fallbacks, limits), 60fps-animation (transform and
opacity only; shadows via pseudo-element opacity), accessible-animation (tiered
reduced motion), micro-interaction (100–250 ms, ease-out in, ease-in out),
page-transition-animation (native View Transitions only, no FrozenRouter),
svg-animation (optional). Skipped: gsap-web, lottie, ascii, all video skills,
media-use, find-skills; specialist libraries (Sonner, Vaul, cmdk, Number Flow)
because the app has no toasts, drawers or command menu.

**Decisions (2026-11-15, user):**
1. Page titles: sentence-case serif everywhere (Fraunces in Cedar,
   Instrument Serif in Winter). Archivo capitals retired (supersedes the
   2026-11-13 "Show" decision); Archivo is no longer loaded.
2. Tabular (fixed-width) digits wherever scores and statistics line up,
   not only in the large serif numerals.
3. The snowy campus stays visible enough to carry the identity in light
   and dark, however calm the surfaces get.
4. Step 3 also shows one data-heavy page (grade review or insights).
5. Motion is part of the redesign, all CSS: View Transitions between pages
   (~200 ms fade + slight slide, plain fallback), scroll-driven reveals,
   staggered lists, hover/focus/press on every control, smoother book turns,
   one motion token set; reduced motion = fades; 60 fps on scroll. Step 3
   shows motion as a recording or a before/after description per page.
6. Fonts: all SIL Open Font License 1.1 (web use and self-hosting allowed):
   Fraunces, Instrument Sans, Instrument Serif, Manrope, Geist Mono.
7. Demo data: a stray unsubmitted draft on "Café case study" (created
   2026-11-14 by manual testing, not by the seed) was deleted; it hid
   "Return to draft" and failed one smoke check.

**Screenshots:** `npx tsx scripts/design-shots.ts` (see its header):
9 pages × cedar/winter × light/dark at 1366, plus 360. Note: full-page
screenshots show the fixed background only behind the first screen; that is
how Playwright stitches a `position: fixed` layer, not a bug.

### Design system v3 (Step 2), all in `src/app/globals.css` unless named

- **Type:** `--app-font-heading` for every `<h1>` and `.display-title`, sentence
  case, `--title-weight` (Fraunces 520 / Instrument Serif 400), h2 at
  `--heading-weight`. Utilities: `text-display` (hero, fluid 2.6–4.6rem),
  `text-title` (page h1, 1.9–2.6rem), `text-section` (h2, 1.375rem),
  `text-numeral` + `numeral` (key number in the serif), `eyebrow` (small
  label, sentence case, ornament ink). Archivo removed from `layout.tsx`.
- **Numbers:** `tabular-nums lining-nums` on `table, dd, input[type=number],
  [role=meter], .num`; `Pill`, `CountList`, `WeightRow` use `.num`.
- **Spacing names** (Tailwind `--spacing-*`): `tight` 0.5, `stack` 1, `sheet`
  1.5, `block` 1.75, `section` 3 rem (e.g. `mb-block`, `p-sheet`).
- **Radius:** Cedar `--radius` 0.7 → 0.5rem (sheets `rounded-xl` = 0.7rem);
  Winter unchanged 0.3rem.
- **Glass:** lit rim through `--tw-inset-shadow` (`--glass-light`,
  `--glass-shade`), `-webkit-` prefix, solid fallback for
  `prefers-reduced-transparency` and for no `backdrop-filter`.
- **Campus visibility:** `--overlay` 40 → 30 % (light), 60 → 50 % (dark);
  glass raised to the computed minimum that keeps every text at 4.5:1 over the
  photo extremes (`tests/contrast.test.ts`, 34/34): card 86 / 81 / 91 / 81 %,
  shell 74 / 59 / 82 / 69 % (cedar light, cedar dark, winter light, winter dark).
- **Motion tokens** (one set, Winter's separate set removed):
  `--motion-dur-instant 100 / quick 160 / base 200 / slow 320 / fill 600 /
  turn 640 ms`, `--motion-stagger 40ms`, `--motion-ease-enter
  (0.16,1,0.3,1)`, `-exit (0.55,0,0.75,0.2)`, `-move (0.65,0,0.35,1)`.
  Tailwind's `ease-out/in/in-out` and default transition map to them; old
  `--motion-ease/rise/grow/reveal/step` are aliases.
- **Page transitions:** `src/components/layout/page-transition.tsx` (React
  `<ViewTransition enter="page-enter" exit="page-exit" default="none">`),
  rendered by `src/app/template.tsx`, `src/app/student/template.tsx`,
  `src/app/instructor/template.tsx`. Old page: fade + 4 px up, 160 ms exit;
  new: fade + 8 px up, 200 ms enter. Form posts on the same page never animate.
- **Entry / scroll:** `.motion-stagger` lists (40 ms steps, max 6); `.reveal`
  (every `Card`) rises in with `animation-timeline: view()` when supported.
  The old "every block of #main on load" stagger was removed (the page
  transition covers navigation; the first screen paints at once, better LCP).
- **Hover / press:** `.motion-lift` = 1 px lift + shadow on its own `::after`
  layer (opacity only), press `scale .985`; buttons transition colours and
  `scale` only (no `transition-all`), press `scale .98`; global
  `:focus-visible` outline 2 px `--ring`, offset 2 px.
- **Reduced motion (tiered):** no travel, scale or scroll-driven motion;
  fades of 100–160 ms; page change = fade; focus and colour kept.
- **Book:** whole turns ease in-out (cubic), released drags ease out;
  durations from the tokens; page lifts `translateZ` up to 18 px mid-turn;
  cast shadow (`.book-shade`) peaks just after lift-off and before landing;
  fold light (`.book-fold`): dark crease, highlight across the curve;
  `will-change` only while turning.
- **Shared components:** `PageHeader` / welcome banner: serif `text-title`,
  ornament line removed; `Card`: `rounded-xl`, `text-section`, `.reveal`;
  `Pill`: no outline; `Meter`: 6 px, solid primary; `Row` / `RowLink`:
  ruled ledger lines (current row: tint + 3 px bar); `Panel` plain = ruled
  section, not a box; `EmptyState`: quiet left-aligned note; inputs `rounded-md`.
- **Screenshots:** `scripts/design-shots.ts` turns `.reveal` off for
  full-page captures only (they do not scroll).

### Audit (Step 1), main findings

- **Type:** three voices on every page (Archivo 900 capitals for every h1,
  Fraunces/Instrument Serif h2, sans body) plus tracked-capital eyebrows. The
  shouting capital page titles ("CLASS PERFORMANCE INSIGHTS", "SETTINGS")
  are the strongest template tell and fight the academic feel. No scale: h2s
  are all one size, key numbers are body text.
- **Layout:** uniform bordered cards, often nested 3–4 deep (grade review:
  panel › book › page › question card). Landing repeats one layout three times
  (heading + example | 2×2 icon tiles). Grids stretch columns to equal height
  and leave dead space (instructor home "My courses").
- **Hierarchy:** the most important item is not first (instructor home: "45
  items need review" at the bottom; student home: the next assessment is a
  small pill). Data is buried in sentences ("63% (alert above 40%)").
- **Colour:** badges in five hues (tan, blue, green, amber, red) on one
  screen; accent used for everything clickable, so nothing stands out.
- **Surfaces:** glass panels have no edge light or depth; a flat 1px border.
  Empty and hidden states are dashed boxes with a centred dot (generic).
- **Motion:** route changes have no transition (View Transitions only on theme
  switch); entry stagger animates content below the fold that nobody sees;
  `motion-lift` and buttons animate `box-shadow` / `transition-all` (paint per
  frame); two near-identical motion token sets per theme; hard-coded
  durations (700, 800 ms); book turn uses an ease-out curve, so the leaving
  page starts at full speed.
- **Small:** 360 px top bar cuts the search field to "Sea"; Winter h2s in
  Instrument Serif 400 read thin at 20–24 px; "UNIVERSITY LMS" tagline.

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
