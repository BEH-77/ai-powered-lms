# Schola redesign — progress

Branch: `feature/design-v2` (never `main`). Commits: `Design: <summary>`.
Scope: visual design and motion only. Routes, data, content, flow and
navigation of WF-01 to WF-19 stay as they are.

## Status

| Step | State |
|------|-------|
| 1. Design direction | Done: **both**, as two switchable themes (see Decision) |
| 2. Design system (tokens, components, light/dark, toggle) | Not started |
| 3. Showcase pages (sign-in, student home, instructor home) | Not started |
| 4. Roll-out to every page | Not started |

## Decision (2026-11-13)

One shared design system with two switchable themes, **Cedar Hall**
(default) and **Winter Quad**, each with light and dark modes, selectable
in Settings and in the theme toggle. Same layouts and components; only
tokens and photos change per theme. The listed fixes for each direction
apply. The university crest (`image3.png`) is used in the app.

## Source material

- Originals: `docs/Design_images/` (gitignored, never edited).
  - `image1.jpg` 365×547: campus lobby, carved cedar ceiling with an
    eight-point star rosette, forest-green leather armchairs, cream marble
    floor with dark inlay, crimson stair carpet, warm low light.
  - `image2.jpg` 678×452: campus under snow, ochre/sand gabled houses with
    terracotta roofs, clock tower, terracotta paths, dark conifers,
    overcast grey-blue sky.
  - `image3.png`: university crest (green). Used as a colour reference
    only; not placed in the app.
- Optimized copies (committed): `public/images/campus/`, AVIF + WebP, never
  wider than the source (the photos are small, so designs show them at or
  below native size, or blurred/veiled where they must cover more).
  `lobby-240/365`, `lobby-ceiling-365` (365×240 crop of the ceiling and
  stair), `campus-snow-400/678`.

## Step 1: two directions

Mocks (static HTML, not part of the app) and screenshots are in the session
scratchpad: `mocks/a.html`, `mocks/b.html` (`?view=signin|home&theme=dark`),
`mocks/shots/*.jpg`.

### A · Cedar Hall (the lobby, indoors)

- Mood: warm, rooted, a wood-panelled reading room. Calm authority.
- Palette, light: page `#F9F5EE` (marble cream), card `#FFFDFA`, text
  `#15271E`, muted text `#675849`, primary `#0D5F3B` (armchair / crest
  green), sidebar `#0D3223`, cedar accent `#C68A45` (text `#85491A`),
  borders `#E8E0D2`. Status: ok `#164F2B` on `#DFF6E2`, warn `#734212` on
  `#FFF0D0`, error `#94212A` on `#FFEAE9` (stair carpet), info/"Okay"
  `#30506C` on `#E5F0F8` (winter sky).
- Palette, dark: page `#0E1713`, card `#15221C`, text `#F0EBE0`, muted
  `#A7B1A4`, primary `#7CC7A0` (dark text on buttons `#0D2018`), sidebar
  `#0A120E`, cedar `#E3B072`, borders `#26372E`.
- Type: Fraunces (headings, optical sizes) + Instrument Sans (body).
- Shape and spacing: soft 12–22 px radii, cream cards with a warm low
  shadow, generous padding; deep-green sidebar; eight-point star (from the
  ceiling rosette) as logo, rules and empty states; faint star lattice on
  green surfaces.
- Photos: sign-in shows the lobby in a Moroccan arch at native size on a
  green lattice panel; home pages have a green welcome banner with the
  photo fading in on the right under a dark veil (snow campus for
  students, cedar ceiling for instructors).
- Motion: blocks settle upward in a short stagger (550 ms, soft ease-out),
  meters fill from the left, photos come into focus; all off under
  `prefers-reduced-motion`.

### B · Winter Quad (the campus, outdoors)

- Mood: crisp, airy, editorial; a quiet morning after snowfall.
- Palette, light: page `#F5F6F8` (snow), card `#FFFFFF`, text `#1D2733`
  (slate), muted text `#5A6673`, primary `#A34F32` (terracotta roofs and
  paths), ochre accent `#D4A84B` (house walls), info `#3D5468` (winter
  sky), success `#2F5B47` (conifers), hairlines `#DDE2E8`.
- Palette, dark: page `#10151B`, card `#18202A`, text `#ECEFF3`, muted
  `#9BA7B4`, primary `#E3876A` (dark text on buttons `#1D1210`), ochre
  `#E2C27A`, info `#9FB4C8`, success `#8CCBAA`, hairlines `#2A3441`.
- Type: Instrument Serif (large editorial headings, italics for names) +
  Manrope (body).
- Shape and spacing: crisp 4–8 px radii, 1 px hairlines instead of
  shadows, outlined pills, thin 3 px meters with a terracotta marker, white
  sidebar; gable-roof logo mark (terracotta roof over an ochre wall).
- Photos: sign-in uses the snow campus blurred full-screen under a white
  wash with a frosted-glass card holding a sharp photo strip; home pages
  show the photo as a framed "postcard" beside a large serif greeting.
- Motion: slower fades and gentle slides (600–700 ms), frosted surfaces
  fade in, hairlines draw in; off under `prefers-reduced-motion`.

## Working tree note

Before the full brief arrived, Direction A was drafted directly in the app
(uncommitted on this branch): `globals.css` tokens, fonts in
`app/layout.tsx`, `components/layout/{logo,campus-photo,shell-frame,app-shell}`,
`components/shared/{ui,layout,form,...}`, sign-in layout, home banners, and
extra checks in `tests/contrast.test.ts`. Type check, lint and the 221 unit
tests pass on it. If B is chosen, the tokens and components are reworked;
the image copies and the token-only cleanup of hard-coded colours stay.
Known fixes for A: lattice lines are too strong (halve opacity); the logo
star's centre hole reads as a cog at 20 px (remove it). Images must move
to `next/image` (rule from the brief).

## Pages

| WF | Screen | Done |
|----|--------|------|
| 01 | Sign in | |
| 02 | Student home | |
| 03 | Course overview and study plan | |
| 04 | Understanding check | |
| 05 | Assessment breakdown | |
| 06 | Adaptive practice and hints | |
| 07 | Progress and practice log | |
| 08 | Instructor home | |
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

- "Before" screenshots: build the last pre-redesign commit (`a63c509`) in
  a separate worktree on another port, or check it out after the redesign.
- Browser checks: the Chrome window here is 1280×551 and cannot be resized;
  narrow-width checks need a person.
- Signed-in Chrome cookie redirects `/sign-in` to port 3000 (the configured
  site address); open pages on the test port directly.
