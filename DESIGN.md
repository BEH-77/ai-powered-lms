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
| 3. Showcase (landing, sign-in, both homes, insights) + snow | Done; **waiting for feedback** |
| 4. Roll-out by group | Done (2026-11-16): all 7 groups, after shots, NFR-03 met (back-to-back recheck in PROGRESS.md, Phase 21); "before" worktrees removed |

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
  1.5, `page` 1.75, `section` 3 rem (e.g. `mb-page`, `p-sheet`).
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

### Showcase (Step 3)

- **Landing:** hero panel set low so the first screen is the campus; serif
  `text-display` title, sentence-case eyebrow. Three different section
  layouts, no icon tiles: students = heading + example | numbered ruled list
  (01–04 in serif numerals); instructors = wide heading with the intro beside
  it, then a ruled 2×2 grid (primary top rule) beside a larger example;
  rules = one strip, four columns divided by hairlines, small line icons.
  Closing call to sign in left-aligned (crest | text | button). Wording unchanged.
- **Sign-in:** one sheet (folio) instead of two floating boxes: left leaf =
  wordmark, tagline, photo (arch / postcard), caption in sentence case; right
  leaf = crest, form, reassurance line inside the sheet. `Logo size="lg"` is
  sentence case ("Schola").
- **Student home:** the next deadline leads (tinted block: course as eyebrow,
  title in the serif, due + weak concepts); later items as ledger lines;
  Reminders and "From your instructor" share the side column (no dead space);
  courses = `CourseLedger` (one link per line: code · section, title, standing
  + meter, "Open course →") instead of three identical cards. Facts line
  ("3 courses · next assessment in 3 days") in the banner (`PageHeader meta`).
- **Instructor home:** review queue first, with the count as a serif numeral
  and one ledger line per kind of item (each links to its queue); alerts as
  data: `5/8` numeral, "weak on …", course · section, `ThresholdBar` (share
  with a tick at the alert threshold), % and "alert above n%"; "This term"
  moved into the banner, the alert count to the Alerts header; courses as a
  ledger (title in serif, code, students, sections).
- **Class insights (data-heavy):** share weak per concept as large serif
  tabular numerals beside the bar; question evidence leads with its % in its
  own column; each recurring gap shows `affected/answered` as a numeral.
- **Snow (user request 2026-11-15):** `snow-2d.ts` rewritten, one canvas on
  every page, three.js no longer loaded anywhere (`snow-scene.tsx` kept on
  disk, unused; ask before deleting). Three layers: far (r 1.1–1.8 px, 10–18
  px/s, alpha .45–.65, ~1/7000 px²), mid (r 2–3.1, 20–34 px/s, .75–.92,
  1/15000), near (r 3.6–5.4, 38–58 px/s, .9–1, 1/60000, max 30); gusty wind
  per layer depth, per-flake drift and sway; light mode sprite = white core +
  slate rim, dark = core + soft glow; public pages ×1.2, data-heavy pages
  (grading, insights, students, assessments, questions, progress, results)
  ×0.45; depth parallax with the mouse on landing / sign-in; quality steps
  down to 35 % if frames run long; stops for reduced motion (no canvas at
  all), the snow switch, hidden tab, typing. Snow is behind every panel
  (z-index -1), never over text or fields.
- **Bug found and fixed:** the CSS minifier writes `640ms` as `.64s`; the
  book read it as 0.64 ms and turned instantly. `src/lib/motion.ts`
  (`durationMs`, `motionToken`) reads both units; `tests/motion.test.ts`.
- **Tools:** `scripts/design-motion.ts` (7 WebM recordings, incl. snow light /
  dark); `scripts/design-shots.ts` page `insights-data` (CSC 2302). "Before"
  material: worktree of commit `1cdbb9b` built in the scratchpad (node_modules
  copied, `.env` hard-linked, never read).
- **Measured 2026-11-15/16** (`npm run perf`, desktop / mobile, LCP ms · INP ms
  · fps; before = 1cdbb9b, after = this step, same machine, same day; single
  runs vary ±0.5 s LCP and ±100 ms INP here):
  `/` 440·112·60 / 568·72·60 → 504·192·59 / 512·56·60, JS 426 → 187 KB;
  `/sign-in` 1084·208·60 / 524·72·60 → 1008·80·60 / 572·72·60, JS 400 → 162 KB;
  `/student` 2096·72·59 / 1032·104·55 → 764·64·51 (re-runs 1256–1300·144·58–60) / 1056·48·60;
  `/instructor` 768·80·57 / 604·64·60 → 836·72·60 / 1324·48·60;
  `/instructor/insights` 496·88·59 / 800·72·57 → 832·56·60 / 1064·48·60.
  Warm probe of the LCP element (page title): 0.55–0.63 s. CLS 0 on all five.

### Roll-out (Step 4)

- **Before shots:** `scratchpad/before4` (27 pages, cedar light/dark, viewport
  + full) from the 1cdbb9b worktree; after shots in `scratchpad/after4`.
- **Removed (user OK 2026-11-16):** `snow-scene.tsx`, packages `three`,
  `@react-three/fiber`, `@types/three` (drei was never installed). The
  structure test now asserts nothing imports three.js or the scene.
- **Shell:** sidebar tagline "University LMS" in sentence case; the "Soon"
  tag too; the top-bar search shrinks to its icon under 640 px (it is not
  available yet, so nothing is lost). Book cover label in sentence case.
- **Bug fixed:** the spacing token `--spacing-block` made Tailwind's
  `inline-block` also set `inline-size: 1.75rem` (every inline-block text
  squeezed to 28 px since Step 2). Renamed `--spacing-page` (`mb-page`,
  `gap-page`); `tests/design-tokens.test.ts` forbids keyword names.
- **Courses:** student "My courses" = the course ledger (old card grid and
  `StudentCourseCard` removed); course tabs `rounded-xl`; question review
  headings in the serif, labels in sentence case; assessment table header in
  sentence case.
- **Assignments + book:** book cover title in the serif at full contrast;
  help panels (Ask Schola, Ask AI) side by side on wide screens; labels in
  sentence case.
- **Practice + progress:** question prompts (open and reviewed) in the serif;
  "Your mastery" heading in the serif; finished-session list as ledger lines
  instead of boxes; tabular digits on question counts, mastery, scores, week
  chart scale and values, past measurements; results page: score as a serif
  numeral, table header in sentence case on one line, action buttons side by
  side; week-chart table header in sentence case.
- **Bug fixed:** `Row` / `RowLink` dropped their rule with `last:border-b-0`,
  but pages wrap each row in its own `<li>`, so every ledger line inside a
  list had no rule (measured 0 px on progress and practice). Now only the
  last row of a list drops it (`[li:last-child>&]`).
- **Grading:** `Subheading` (h3 inside cards: "All feedback", "Approved
  rubric", "Ready to release", "Instructor review and approval") in the serif
  at base size; `RowText` takes the free width (`flex-1`), so a row's status
  pill stays at the right instead of dropping under a long detail line (it
  did on half the feedback queue); detail lines ("AI 8.5 · final 8.5 / 20")
  in tabular digits. Also applies to assignment details and student
  assignments, checked.
- **Insights** (main view done in Step 3): filter bar and "Recurring gaps"
  bar `rounded-xl` like every sheet; evidence excerpts as ruled lines instead
  of boxes inside the gap card; "% weak" across assessments in tabular digits.
- **Students:** filter bar `rounded-xl`; "Given to …" heading in the serif;
  given practice / notes and the hint history as ruled lines instead of boxes
  (checked on a profile with hints and on one without).
- **Settings** (both roles): Theme / Mode / Motion legends in sentence case,
  no tracked capitals; loading skeleton `rounded-xl` (in 3/7).
- **Probe note:** a hydration warning seen in dev on some pages came from the
  screenshot probe setting `style.animation` on `.reveal` before React had
  hydrated; clean loads log no console errors.
- **After shots (2026-11-16):** same 27 pages × cedar light/dark × viewport
  + full (108) in the old session's scratchpad `after4`, beside `before4`
  (`…/5b649096-…/scratchpad/`), from a production build of `cd825cd`.
- **Load test (NFR-03), 2026-11-16, this machine just after a restart:**
  | Build | Rounds | Within 3 s | Median · p95 · slowest | Result |
  |---|---|---|---|---|
  | after (cd825cd) | 1 | 100 % | 71 · 216 · 435 ms | PASS |
  | after | 3 | 94.4 % | 72 ms · 8.9 s · 150 s | FAIL (one ~145 s global stall; a leftover dev server was also running) |
  | after | 3 | 94.4 % | 73 ms · 7.2 s · 8.7 s | FAIL (one ~7 s global stall, dev server gone) |
  | after, fresh server | 3 | 93.8 % | 347 ms · 3.7 s · 10.4 s | FAIL (slow tail spread over all screens) |
  | before (1cdbb9b), fresh server | 3 | 98.1 % | 279 ms · 2.4 s · 6.2 s | PASS |
  Screens alone are equally fast in both builds (≈60–190 ms); no server
  errors, PostgreSQL log clean. Server-side code barely differs from
  1cdbb9b (three `template.tsx` with `<ViewTransition>`, root layout, three.js
  removed). Not explained yet; numbers vary a lot between runs here. Next
  idea: before/after back to back on a quiet machine, `LOAD_TRACE` on both.
- **Load test resolved (2026-11-16, later):** back to back on a quieter machine,
  fresh server each, 3 rounds: a63c509 / 1cdbb9b / be7f5db all 100 % within 3 s, p95
  138 / 141 / 150 ms. The failures above were the machine, not the code (details in
  PROGRESS.md, Phase 21).
- **Gotcha:** stopping a background `npx next dev/start` task only ends the
  shell wrapper on Windows; the server keeps its port. Stop it by PID
  (`Get-NetTCPConnection -LocalPort <port>`).
- **"Before" commit:** v3 uses `1cdbb9b` (worktree still registered). The
  older resume note's `a63c509` is the v2 baseline (11 commits earlier).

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
