# Schola redesign — progress

## 3D pass (branch `feature/3d`, started 2026-11-16)

Goal: 3D design, visuals and transitions on top of design v3. Routes, data,
wireframe content and functionality unchanged. Kept: the fixed campus
background, the snow layer, frosted panels, the Fraunces type system, motion
tokens, the book, both themes, light/dark, the "Falling snow" switch.
Where the notes below disagree with older sections of this file ("three.js
no longer loaded anywhere", "Removed … three"), the 3D pass wins.

| Step | State |
|------|-------|
| 0. Skill plan | Done, approved 2026-11-16 ("OK" to all eight points below) |
| 1. Landing + sign-in 3D scene | Done (2026-11-16); user said "continue" (2026-11-17) |
| 2. Transition into the app + in-app CSS 3D (page transitions, tilt, book, parallax, snow depth) | Done, approved 2026-11-17 (snow stays behind the panels); see "Step 2" |
| 3. Polish, fallbacks, full checks | Done (2026-11-17); **waiting for feedback**; see "Step 3" |

Process (user's brief): after each step show screenshots / numbers and wait
for feedback; after each step run type check, lint, unit and database tests,
production build, smoke run, accessibility audit and a live Playwright pass
(scroll, page turns, hover, theme switch, 360 / 1366 / 1920 px, reduced
motion); never weaken a test; stop the server after each run; commit after
each step as "3D: <summary>"; never push, merge, touch main or read `.env`.
Packages allowed: `three`, `@react-three/fiber`, `@react-three/drei`; ask
before any other.

### Decisions (Step 0, user OK 2026-11-16)

1. `style-sampling` is not used (it is a video-episode template skill, not a
   photo-matching tool); the photo's colours are sampled with Pillow instead.
2. `lightweight-3d-effects`: its tilt guidance only, hand-written (CSS + a
   small pointer handler). No Zdog / Vanta / Vanilla-Tilt package.
3. Testing uses the project's own Playwright (as `scripts/perf.ts` does);
   `playwright-cli` is not installed and nothing was installed for it.
4. Packages back in: `three` **0.182** (not the latest: the latest prints a
   deprecation warning in the console with React Three Fiber),
   `@react-three/fiber` 9.8.2, `@types/three` (dev). drei not needed so far.
5. The structure test's three.js rule is narrower, not weaker: three.js may
   be imported only by `src/components/backdrop/scene3d/campus-scene.tsx`;
   that file is reached only through one `next/dynamic` import
   (`ssr: false`) in `campus-backdrop.tsx`; the scene is only rendered when
   the variant is not "app". `npm run perf` still checks live that no in-app
   page loads three.js.
6. Photo: the largest original is 1280 × 853 (no larger one supplied), so the
   scene cannot be sharper than today's background and the push-in (Step 2)
   stays short.
7. Depth layers are cut offline (Pillow / OpenCV), with the area behind each
   cut-out filled in. No per-pixel displacement (it smeared the hedges in v2).
8. Entering the app is a fresh page load (email link), and three.js must not
   load there. So: the camera pushes forward on landing → sign-in and again
   when the email is submitted; the first app page finishes the move in CSS
   (the fixed photo settles from a slightly closer zoom, transform only).

### 3D spec: the campus scene (landing and sign-in only)

- **Files:** `src/components/backdrop/scene3d/campus-scene.tsx` (React Three
  Fiber component, the only file importing three.js), `scene3d/shaders.ts`
  (GLSL), `scene-support.ts` (`canRun3D`, `whenIdle`; no three.js),
  `campus-backdrop.tsx` (decides 3D / 2D / static and mounts the scene),
  `.campus-backdrop__scene` in `globals.css` (opacity fade only).
- **Layers,** drawn back to front with no depth buffer:
  1. *plate*: the photo with both near trees filled in
     (`campus-plate-1280.webp`). Sky, buildings and bare trees at the far
     depth (10 units); the lawn is a real ground plane receding from the
     bottom edge (2 units) to the kerb (photo y 492 of 853);
  2. far snow (70 % of the flakes) between the buildings and the near trees;
  3. the right-hand pine, cut out by the matte: foot at the kerb (far depth),
     crown leaning towards the camera (5 units);
  4. the left-hand cedar, cut out, nearest (3.2 units);
  5. near snow (30 %) in front of everything.
- **Layer images:** `python -I scripts/campus-depth.py [preview-folder]`
  writes `campus-matte-1280.webp` (lossless, 14 KB; white = the two trees) and
  `campus-plate-1280.webp` (183 KB). Matte: dark pixels inside a hand-drawn
  outline per tree, closed into a silhouette, thin branches of the bare trees
  behind dropped, 4 px collar, 1 px feather. Plate: near the cut each hidden
  pixel is the mirror image of the background across the edge (no smear, no
  stretch), deep inside a soft fill. Tree colours come from the photo itself
  (`campus-bg-1280.webp`).
- **Projection:** every layer's colour is the photo projected from the
  *resting* camera (computed per pixel in the fragment shader), so at rest
  the layers put the photo back where CSS shows it (`object-fit: cover`,
  zoom 1.05), and the hand-over from the static background is a plain
  opacity fade. Only a moving camera reveals depth; no pixel is displaced on
  its own. Colours stay in sRGB end to end (textures `NoColorSpace`, Canvas
  `flat linear`); the page-colour overlay is read from the computed style of
  `.campus-backdrop__overlay`, so canvas and CSS cannot disagree, and is
  re-read on theme / mode change.
- **Sharpness:** the photo is shown larger than it is (1280 texels across a
  1366 px or wider window). The browser enlarges the static `<img>` with a
  bicubic filter; the GPU's bilinear filter gave only about 70 % of its edge
  contrast (measured, flakes removed). The layer shader therefore enlarges
  with Catmull-Rom (nine bilinear fetches); when the photo is shown smaller
  than it is, it uses the mipmaps. Cut-out layers discard pixels outside the
  matte before any photo fetch. Result: 106–126 % of the static photo's edge
  contrast, same frame rate.
- **Light:** no lights on a photo. One broad, slow brightening drifts across
  all layers alike (±3 % landing, ±1.2 % sign-in), like thin cloud moving.
- **Snow:** points in two depth ranges; fall, wind (three summed sines) and
  sway in world units, so far flakes are small and slow, near ones large and
  quick and they shift with the camera. Seeded (the same every visit).
  280–900 flakes by window area; sign-in shows 45 % of them. Light mode:
  white core with a faint slate rim; dark mode: core in a soft glow; very
  near flakes are out of focus.
- **Camera:** follows the cursor (mouse only; landing: the cedar shifts about
  9 px and the buildings 3 px on a 768 px high window; sign-in a little over
  half of that), eases down and forward as the landing page scrolls, and
  sways by about a pixel on its own so depth shows without a mouse.
- **When it runs:** the backdrop waits for `load`, then for the largest
  contentful paint to have been settled for 350 ms, then for an idle moment;
  only then is the three.js chunk requested (235 KB). The canvas fades in
  after its first frame. Landing ↔ sign-in keeps the same canvas (the look
  eases from one to the other).
- **Fallbacks:** reduced motion or "Falling snow" off → the static photo, no
  canvas, three.js never downloaded. No hardware WebGL 2, data saver, under
  4 GB memory or under 4 threads → the 2D snow of v3 over the photo. A thrown
  error, a lost WebGL context or a failed image download → the 2D snow.
- **Budget:** pixel ratio at most 1.5; if 120 frames average over 22 ms the
  ratio drops to 1, after three such rounds the scene gives up (2D snow).
  Frames are drawn only while running (not while the tab is hidden or
  someone types); everything is disposed on unmount. While it moves,
  `<html data-backdrop-live>` takes the blur off the glass as in v3.
- **Check:** `npx next start -p 3310`, then
  `SCENE_URL=http://localhost:3310 SCENE_SHOTS=<folder> npx tsx scripts/scene-check.ts`
  (a visible Chromium with the GPU on): start after the largest paint, fps at
  rest / with the cursor / on scroll, pixel ratio, one canvas, themes, every
  fallback, landing → sign-in, reduced motion switched on and off.

### Step 1 results (2026-11-16, late evening): done, waiting for feedback

Checks, all on the final code: type check, lint, 270 unit tests, 127
database tests, production build, smoke run 270 / 270 with 45 pages audited
for accessibility, `scripts/scene-check.ts` (all checks), NFR-03 load test
PASS (100 % within 3 s; median 68 ms, 95th percentile 155 ms).
Screenshots: `docs/Design_screenshots/3d-step1/` (27, local only).

`scripts/scene-check.ts` (visible Chromium, GPU on, this machine):

| Page | Width | LCP | three.js requested | Pixel ratio | fps at rest | with cursor | on scroll |
|---|---|---|---|---|---|---|---|
| Landing | 1920 | 588 ms | 1270 ms | 1.0 | 60 | 60 | 58 |
| Landing | 1366 | 444 ms | 1079 ms | 1.0 | 60 | 59 | 59 |
| Landing | 360 | 504 ms | 1026 ms | 1.5 | 60 | – | 60 |
| Sign-in | 1920 | 928 ms | 1338 ms | 1.0 | 60 | 60 | – |
| Sign-in | 1366 | 772 ms | 1172 ms | 1.0 | 60 | 60 | – |
| Sign-in | 360 | 664 ms | 1060 ms | 1.5 | 60 | – | – |

`npm run perf` (LCP · CLS · INP · scroll fps · JS):

| Page | Desktop | Mobile 360 | Reduced motion |
|---|---|---|---|
| `/` | 504 ms · 0 · 88 ms · 59 · 425 KB | 532 ms · 0 · 64 ms · 60 · 425 KB | 400 ms · 0 · 32 ms · 58 · 189 KB |
| `/sign-in` | 824 ms · 0 · 72 ms · 60 · 399 KB | 728 ms · 0 · 72 ms · 60 · 399 KB | 736 ms · 0 · 40 ms · 60 · 163 KB |

In-app pages: 167–176 KB of JS, three.js never loaded, 23 of 24 budget runs
within the budget.

- **Sharpness, the scene at rest against the static photo** (flakes removed
  by a per-pixel median of five frames): edge contrast 111 % (sky) and 106 %
  (roofs, lawn) of the photo's at 1366; 126 % and 118 % at 1920. Tone +1.1 to
  +1.6 % (the overcast light, which eases in after the fade). 4.3–5.7 grey
  levels apart once the tone is taken out: about 2 from AVIF (page) against
  WebP (scene), the rest from offsets under 1 px (the camera's own sway; a
  canvas a whole number of pixels wide). A layer 1 px out of place would
  measure 8–9. `scene-check.ts` now fails under 92 % sharpness, over 4 %
  tone or over 7 levels.
- **Found on the way:** the first comparison showed the scene up to 3.5 px
  off. That was the test, not the scene: the check runs in a visible window,
  the real mouse cursor sat over it and the camera followed it. The
  sharpness part of the check keeps pointer moves from the page.
- **Outside the budget, not caused by 3D:** grade review
  (`/instructor/grading/<set>`) on desktop scrolls at 53–55 fps (4–5 long
  frames). The pre-3D commit 215f962 measures 49–55 on the same machine the
  same evening. It has no 3D code; left for Step 3 (polish) unless the user
  wants it sooner.
- **Demo data (user's OK 2026-11-16):** a stray unsubmitted draft by the
  demo student Amine Tazi on "Café case study" (created 2026-11-16 13:29 UTC,
  before the 3D work; the same thing as on 2026-11-15) hid "Return to draft"
  and failed one smoke check. Deleted; smoke then 270 / 270. `npm run perf`
  did not create it (checked before and after a run); the source is unknown.
- `scripts/perf.ts`: the table column that was headed "3D" only said that a
  canvas exists (the 2D snow inside the app). It is now "canvas", next to a
  real "three" column. No check changed.

### Step 2: the way into the app, and depth inside it (2026-11-17)

Shared numbers and rules: `src/lib/depth.ts` (tested in `tests/depth.test.ts`).
Everything moves by transform and opacity only.

- **The way in.** The 3D camera moves into the campus a little at each step:
  landing 0, sign-in 0.2, "check your email" 0.5 scene units (buildings at
  10, the lawn's bottom edge at 2, so it is enlarged at most 1.33×; the
  photo is only 1280 px wide). It eases there over about a second; a page
  that opens on sign-in starts at rest so the fade from the static photo
  stays seamless. "Check your email" leaves a mark (`schola-enter-at`,
  localStorage); the first app page loaded within 20 minutes (the sign-in
  link lasts 15) is marked `<html data-entering>` by `ENTER_SCRIPT` in
  `<head>`, before anything paints, and its photo settles from the zoom the
  pushed-in camera showed (`--enter-from` 1.1053 = 1.05 × 10 / 9.5) to its
  rest (1.05) over 1.1 s. The mark is used once. Not with reduced motion or
  "Falling snow" off. (Entering the app is a fresh page load through the
  email link, so this hand-over is how the move continues; three.js never
  loads in the app.)
- **Page transitions.** The existing View Transitions (160 ms out, 200 ms in
  after 60 ms) now have depth: the old page falls back
  (`perspective(1200px) translateZ(-40px)`, about 3 % smaller) and the new
  one arrives from slightly nearer (`translateZ(32px)`). Reduced motion:
  the plain fades as before.
- **Cards** (`<Card>` has `data-tilt`; `src/components/layout/card-tilt.ts`,
  started by the background inside the app with a mouse and motion allowed):
  the part under the cursor dips away, at most 3° on a card of 360 px or
  less, proportionally less on larger ones (a 640 px card about 1.7°); the
  card lifts 2 px with the raised shadow; a soft light follows the cursor on
  the glass, under the text, and the nearest edge catches it (brass or gold
  in light mode, where white does not show on the pale glass; white in dark
  mode). Never on a card holding a book, on a card whose text field has the
  focus, while a button is held, or while the page scrolls. Settles back in
  320 ms when the cursor leaves.
- **The book.** An open spread lies at a 2° angle, as on a desk (flat with
  reduced motion). The page edges under it stack up on the side already read
  and the side still to read (0–3 lines each, `stackEdges`). The turning
  sheet has a 3 px edge, shown only near edge-on, in the border's tone; the
  light on its bend travels from the spine across the page as it lifts and
  back as it lands; a shadow across the spine is deepest halfway. The turn
  now uses one perspective (3200 px): the book used to apply two (a
  `perspective` on the frame and `perspective()` in each page's transform),
  which swung the page far past the book's top and bottom mid-turn.
- **Background.** Inside the app, with a mouse, the photo shifts up to 4 px
  with the cursor (8 px measured from far left to far right) and the 2D snow
  layers by depth, 2 / 5 / 11 px, so near flakes visibly pass in front of
  the campus. The snow stays behind the panels, never over text. Not while
  the first app page settles in.
- **Fallbacks.** Reduced motion: no settle, no tilt, no parallax, the book
  flat, plain fades. "Falling snow" off: no settle, no tilt, no parallax;
  the book's angle and page transitions follow reduced motion only (they
  are not the background). Touch: no tilt, no parallax.
- **Decision (user confirmed 2026-11-17):** "near flakes pass in front of
  the background, never over text" means depth within the background layer
  only (near flakes larger, faster and shifting most). No snow layer above
  the panels. Keep it as built.
- **Performance lesson:** driving the tilt and the book's light through CSS
  custom properties cost 3–6 fps: they are inherited, so the browser
  restyled the whole card or book (forms included) every frame. The script
  now writes `transform` / `opacity` on the few moving elements only.
- **Check / material:** `scripts/depth-shots.ts` (headed Chromium placed off
  screen, because the real mouse resting over a visible window sends its own
  pointer moves and the page follows them). Screenshots before / after,
  frame rates, and with `DEPTH_LABEL=after…` the fallback checks (exit 1 on a
  problem). `DEPTH_SIZE=1920x1080` for another size.

**Step 2 results (this machine, 2026-11-17).** Before = Step 1 build
(9259a75), after = Step 2; same machine, same session, window off screen.

| What | Before | After (1366) | After (1920) |
|---|---|---|---|
| Cursor sweeping the background | 60 fps | 60 fps (p95 17 ms) | 60 fps |
| Cursor circling a card | 60 fps (no tilt) | 54–57 fps (p95 17 ms, 1–2 long frames) | 57 fps |
| Page turns (4 in a row) | 54 / 59 / 60 / 60 | 55–60 (p95 17 ms) | 59–60 |
| Background shift, cursor left → right | 0 px | 7.7 px | – |

Card hover, isolated (each light / shadow layer switched off in turn, two
rounds): every variant 59–60 fps; occasional long frames appear in any
variant, including the tilt alone, on this machine's background load.
`npm run perf`: all 24 budget runs within the budget (grade review desktop
now 56 fps, was 53–55); INP 40–104 ms; LCP 456–1564 ms; CLS ≤ 0.068 (the
assignments page on mobile, as before); in-app JS 168–178 KB (+1–2 KB);
three.js on "/" and "/sign-in" only. `scripts/scene-check.ts`: all checks
pass (landing at rest unchanged: 106–126 % sharp). Smoke 270 / 270 (45
pages audited for accessibility). NFR-03 PASS (100 % within 3 s; median 70
ms, p95 173 ms). Unit tests 278, database tests 127, type check, lint,
build: pass. Screenshots: `docs/Design_screenshots/3d-step2/` (local only;
`sheet-*.png` are side-by-side sheets).

**Step 2 status:** approved by the user 2026-11-17 ("Approved"), committed
on `feature/3d` (b18a6ab, this note in the next commit). Not pushed.

### Step 3: polish, fallbacks, full checks (2026-11-17)

The task list as planned (results below it). Same rules as before:
transform / opacity only, no new package.

1. **Card hover frames.** Circling a card measures 54–57 fps at 1366 (1–2
   long frames) against 60 before. Find the cause (profile one hover in a
   trace); aim for 58–60 or record why it is machine noise.
2. **Grade review scroll** (`/instructor/grading/<set>`, desktop): 56 fps
   now, 49–55 before 3D. Check the remaining long frames (the book with
   many pages); keep it within the budget.
3. **CLS on the assignments page, mobile** (0.068, older than 3D): find the
   moving element and remove the shift if it is cheap.
4. **Fallbacks, all at once,** on landing, sign-in and two app pages:
   reduced motion, "Falling snow" off, no WebGL 2 / low memory (2D snow),
   lost WebGL context, failed image download, touch (no tilt, no parallax),
   theme switch mid-motion, and the entry settle with an expired or reused
   `schola-enter-at` mark.
5. **Keyboard and focus.** Tilt off while a field inside the card has focus
   (built); check focus rings are not clipped or skewed by the tilt or the
   book's 2° angle, and that tab order is unchanged.
6. **Widths.** 360 / 1366 / 1920 px screenshots of every 3D surface
   (landing, sign-in, "check your email", entry settle, a tilted card, a
   book turn, page transition mid-frame); narrow-width and real touch need
   a person (Chrome here is 1280×551).
7. **Clean-up.** Remove dead code or unused tokens left by Steps 1–2;
   bring the older sections of this file that still say "three.js no longer
   loaded" in line with the 3D pass, or point them here.
8. **Full checks:** type check, lint, unit and database tests, production
   build, smoke + accessibility audit, NFR-03 load test, `npm run perf`,
   `scripts/scene-check.ts`, `scripts/depth-shots.ts` with the fallback
   labels; stop the server; commit "3D: Step 3 …".

**Step 3 results.** Measured with throwaway trace scripts (Chrome traces,
1366 × 768, window off screen; kept out of the repo).

1. **Card hover.** The cost was style work, not drawing: about 6.5–8 ms of
   style recalculation per frame while circling a card (0.7 ms with the
   tilt off). Any inline change on a card restyles about 13 elements
   inside it (Chrome's own behaviour, even for opacity), and each was made
   dearer by the finished entrance animations still holding their end
   state (`fill: both`). Fixes: entrances fill `backwards` (they have only a
   `from` frame, so nothing changes on screen; isolated: 3.1 → 1.3 ms a
   frame), and the tilt eases in script (`follow()` in `src/lib/depth.ts`,
   50 ms time constant, the feel of the old 160 ms transition) instead of
   restarting a CSS transition on every pointer move (a small gain: 5.0
   against 5.3 ms with a transition put back; kept because it no longer
   starts a transition on every move). Result: circling a card 58–60 fps
   in four rounds (was 53–57), 60 fps in `depth-shots.ts` at 1366 and
   1920, 57–58 at 360. `will-change: transform` was tried: no gain.
2. **Grade review scroll.** Warm (second visit onwards): 57–58 fps. Cold
   (fresh browser, first scroll): 51–54, before and after Step 3 alike, and
   49–55 before any 3D: the first paint and rasterising of a very long page
   (every book page is in the HTML) and shader compiling. Switching off the
   snow, the book's depth, all animations or the glass each gained only 2–3
   fps on the cold round. Putting the scroll reveal back on `fill: both`
   made the warm rounds worse (55–56 fps, about 40 % more raster), so
   `backwards` helps here too. `npm run perf` (full run): 58 fps, within the
   budget. A single-page run of `perf.ts` stays cold (its warm-up is the
   landing page) and can read 53; not changed.
3. **CLS, assignments page on phones: 0.068 → 0.000–0.001.** Not 3D: the
   book renders as a two-page spread until its script measures its width,
   then switches to one page, and the cover jumped from half to full width
   (and the spine shade from right to left). Under 880 px the first paint
   now already shows one page (CSS on `[data-book-frame]:not([data-measured])`
   in `globals.css`; `tests/depth.test.ts` keeps 880 equal to
   `SPREAD_MIN_WIDTH`). Grade review on phones: 0. The 0.0012 left is the
   top bar's account group growing 2 px after a click (counted as input).
4. **Fallbacks:** new `scripts/fallback-check.ts` (exit 1 on a problem).
   Under 4 GB memory, under 4 threads, data saver → 2D snow, three.js never
   downloaded; WebGL context lost and a scene image failing → the 2D snow
   takes over, no script error; theme switched while the camera moves → the
   scene keeps running (57–60 fps); theme switched while a card tilts → it
   keeps tilting, its light recolours, the snow stays; touch on a phone and
   on a touch-screen desktop → no tilt, no background shift; an expired
   "check your email" mark → no settle and cleared; a fresh one → the first
   app page settles, a reload does not; it survives a visit to "/" first.
   Reduced motion / snow off / no WebGL remain in `scene-check.ts` and
   `depth-shots.ts` (all pass).
5. **Keyboard.** A tilting card now also lets go when anything inside it
   has keyboard focus (`:focus-visible`), not only a text field, so a focus
   ring is never drawn at an angle (mouse clicks do not count). The book
   keeps its 2° angle (approved in Step 2; flattening it on focus would move
   the page as a student starts typing). `fallback-check.ts` tabs through
   student home (mouse resting on a card) and the assignments book: 19 and
   17 stops, order as in the page, no positive tabindex, nothing focused in
   a tilted card, a decorative layer or a hidden page, no focus ring cut off.
6. **Widths:** `docs/Design_screenshots/3d-step3/` (local only):
   `depth-1366x768`, `depth-1920x1080`, `depth-360x740` (14 each: the way
   in, entry settle, parallax, tilted card light/dark, page transition
   mid-frame, book at rest and turning) and `scene/` (landing and sign-in at
   1920 / 1366 / 360, themes, fallbacks). `depth-shots.ts` now opens the
   phone menu before the page-transition step and treats a one-page book as
   flat (both failed at 360 px; script fixes, not app fixes). Real touch
   and a real narrow window still need a person.
7. **Clean-up.** Removed four unused motion aliases (`--motion-rise`,
   `--motion-grow`, `--motion-reveal`, `--motion-step`; nothing read them).
   Older sections of this file that said "three.js no longer loaded" now
   point here; the book's spread rule corrected (a book ≥ 880 px wide, not a
   ≥ 1280 px screen). No dead code from Steps 1–2 found
   (`useBackdropLive` in `backdrop-motion.ts` is unused but from design v3,
   2026-11-13; left).
8. **Full checks (final code):** type check, lint, unit tests 281, database
   tests 127, production build, smoke 270 / 270 (45 pages audited for
   accessibility), NFR-03 PASS (100 % within 3 s; median 83 ms, p95 263 ms),
   `npm run perf` 23 / 24 within the budget (the miss: assignments desktop
   INP 208 ms once; three re-runs 64–72 ms), `scene-check.ts` all pass on
   the second run (the first had landing 1920 "cursor" at 53 fps once; the
   check runs in a visible window), `depth-shots.ts` all pass at three
   widths, `fallback-check.ts` all pass. Server stopped.

**Flag for the user (not 3D):** the load test's information-only
"capacity" part (100 users, no pause) took 505 s: median 3.1 s, only
49.5 % within 3 s, and the slowest 5 % about 8 minutes; the server log
shows no error. No earlier capacity numbers are recorded here to compare with.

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
  disk, unused; ask before deleting). *Superseded on the public pages by the
  3D pass (top of this file): landing and sign-in draw the 3D campus scene;
  the 2D snow is the app's and the fallback.* Three layers: far (r 1.1–1.8 px, 10–18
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
  *3D pass: `three`, `@react-three/fiber` and `@types/three` are back, and the
  structure test allows three.js in `scene3d/campus-scene.tsx` only (see the
  3D pass, decisions 4 and 5).*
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
- Snow: landing and sign-in = the 3D campus scene (see "3D spec: the campus
  scene" at the top; `snow-scene.tsx` is gone). Inside the app = 2D canvas
  (`snow-2d.ts`, 35–90 flakes), never three.js (structure test + `npm run
  perf` check); also the fallback wherever the scene cannot run.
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
- A book at least 880 px wide (measured, `SPREAD_MIN_WIDTH`): two-page
  spread; under 880 px screens the first paint already shows one page (CSS,
  before the book measures itself; 3D Step 3). Turn = 3D curl (~520 ms):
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
