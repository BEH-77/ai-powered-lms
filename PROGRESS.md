# PROGRESS — Schola v1 build

This is the historical record of the original prototype. See [README.md](README.md) for current setup and [LMS-TRACEABILITY.md](LMS-TRACEABILITY.md) for the finalized database integration.

Source of truth for the one-run build of issues #3–#22 on `feature/v1-prototype`.
If a session is interrupted: re-read this file and continue from the first
phase that is not marked **done**.

Numbering: Phase N covers issue #(N+1) — Phase 0 was #1, Phase 1 was #2.

## Standing rules for this build
- `AI_MODE=mock` for every AI feature. No real API calls (no Anthropic SDK installed).
- Seed data uses only the 4 demo courses (CSC 1401, CSC 2302, ACC 2301, IR 1301).
  No database / SQL course content.
- Never read or edit `.env`. New variables go to `.env.example` and are reported.
- Never push, merge or switch to `main`.
- Ask before: resetting/dropping the database, deleting migrations, removing
  working features, adding a package that is not in the CLAUDE.md tech stack.
- **UI from Phase 14 on (user's instruction, 2026-11-12):** build every screen from the
  shared components (`src/components/shared/`, `src/components/ui/`) and Tailwind theme
  tokens only — no one-off colors or spacing in pages — so the whole app can be restyled
  in one place. A new visual pattern becomes a shared component first. Finished screens
  (Phases 1–13) are not reworked for this.
  Enforced by `tests/structure.test.ts`: a screen file under `src/app` that is not on the
  list of Phase 1–13 screens fails the test if it contains `className` or `style=`.
- Per phase: implement → `npm run typecheck` → `npm run lint` → `npm test`
  → `npm run build` → `npm run smoke` → update this file → commit `Phase N: <summary> (#issue)`.

## Phases

| Phase | Issue | Screen(s) | Scope | Requirements | Status |
|---|---|---|---|---|---|
| 0 | #1 | — | Setup: Next.js, Tailwind, shadcn/ui, Prisma | — | done (b3af951) |
| 1 | #2 | WF-01 | Sign in and roles | FR-001, FR-002 | done (5d2d2b5) |
| 2 | #3 | WF-02 | Student home | FR-003, FR-033 · NFR-07 | done |
| 3 | #4 | WF-08 | Instructor home | FR-004, FR-039 · NFR-08, NFR-11 | done |
| 4 | #5 | WF-09 | Course setup, sections, roster import | FR-005, FR-006 | done |
| 5 | #6 | WF-09 | Resource upload and concept mapping | FR-007, FR-008, FR-009, FR-010, FR-011 | done |
| 6 | #7 | WF-10 | Question generation and review queue | FR-012, FR-013, FR-014, FR-015 | done |
| 7 | #8 | WF-04 | Understanding check | FR-016, FR-017, FR-018 · NFR-04 | done |
| 8 | #9 | WF-05 | Assessment import and breakdown | FR-019, FR-020, FR-021 · NFR-11 | done |
| 9 | #10 | WF-06 | Guidance: hints, explanations, source links | FR-022, FR-023, FR-024, FR-025 (+ FR-012, FR-014 student side) | done |
| 10 | #11 | WF-06 | Adaptive difficulty | FR-026, FR-027, FR-028 | done |
| 11 | #12 | WF-03, WF-07 | Progress, study plan, practice log | FR-029, FR-030, FR-031, FR-032 (+ FR-011 student view) | done |
| 12 | #13 | WF-11 | Class insights | FR-034, FR-035, FR-036, FR-037, FR-038, FR-042, FR-056, FR-061 · NFR-11, NFR-16 | done |
| 13 | #14 | WF-12 | Student profile and hint history | FR-040, FR-041, FR-059 · NFR-08 | done |
| 14 | #15 | WF-13 | Assignment creation | FR-043, FR-044 | done |
| 15 | #16 | WF-14 | Grading criteria chat | FR-045, FR-046, FR-047 · NFR-13 | done |
| 16 | #17 | WF-18 | Student submission | FR-048, FR-062 (+ FR-022, FR-024 on graded work) | done |
| 17 | #18 | WF-15 | Draft AI grading and review | FR-049, FR-050, FR-051, FR-052, FR-053 · NFR-05 | done |
| 18 | #19 | WF-16 | Grade approval and release | FR-054, FR-055 · NFR-17 | done |
| 19 | #20 | WF-19 | Feedback review with evidence | FR-063, FR-064 (+ FR-052) | done |
| 20 | #21 | WF-17 | Resource coverage and course chat | FR-057, FR-058, FR-060 | done |
| 21 | #22 | all | Quality checks: security, privacy, accessibility, browsers, performance | NFR-01 … NFR-18 | done |

## Build-wide decisions (made before Phase 2)
- **Tests without a new package:** Node's built-in test runner (`node --test`)
  run through `tsx` (already a dev dependency). `npm test`. No Vitest/Playwright
  added, because they are not in the CLAUDE.md tech stack.
- **Type check:** `npm run typecheck` = `next typegen && tsc --noEmit`
  (Next 16 needs generated route types for `LayoutProps`).
- **No new runtime packages:** CSV parsing, the PDF writer (FR-032 export and
  seeded lecture PDFs) and the mock AI are small hand-written modules.
- **Schema grows per phase**, one additive migration per phase that needs one.
  Seed stays idempotent (fixed ids + upserts) so it can be re-run without a reset.
- **Ratings** are derived, never stored: mastery ≥ 80 Strong, ≥ 60 Okay, else Weak.
- **Privacy minimum** (NFR-11): one constant, 5 students, used by every aggregate.

## Phase notes
(Each phase adds: what was built, decisions, shortcuts, open questions.)

### Phase 2 (#3) — Student home (WF-02) — done
- **Built:** `/student` (greeting, Coming up, Reminders, My courses), `/student/courses`,
  `/student/courses/[courseId]` ("Where you stand" + coming up; study plan arrives in
  Phase 11), `/student/settings` (48-hour reminder opt-in).
- **Schema:** `User.remindersOptIn`, `Concept`, `MasteryRecord`, `Assessment`,
  `AssessmentQuestion`, `Notification` (migration `concepts_mastery_assessments`).
- **Seed:** now 16 students + 2 instructors. Section sizes: CSC 1401/A 8, CSC 1401/B 3,
  CSC 2302 8, ACC 2301 4, IR 1301 7 — so two groups sit under the 5-student privacy
  minimum on purpose. 20 published concepts, 6 weeks of mastery history, 9 quizzes
  (past ones released). Dr. Hassan Mernissi co-teaches ACC 2301 only (for NFR-08 checks).
- **Shared foundations added here:** UI kit (`src/components/shared/ui.tsx`), access rules
  (`src/server/access.ts`, `requireEnrollment`, `requireCourseInstructor`), rating /
  privacy / date helpers, mock-AI content catalogue (`src/lib/ai/catalog.ts`).
- **Verification tooling:** `npm run typecheck`, `npm run lint`, `npm test` (node:test),
  `npm run build`, and `npm run smoke` — requests every page as each demo account
  against a running server and checks what each role gets.
- **Decisions / shortcuts:**
  - Reminders (FR-033) are in-app only and are created the first time the student opens
    the dashboard inside the 48-hour window (no background job, no email in v1).
  - `npm run smoke` signs in by minting the Auth.js session cookie from `AUTH_SECRET`
    in the environment (never printed). It does not exercise the email-link flow.
  - Next 16 Cache Components: `usePathname()` in the sidebar had to move behind
    `<Suspense>` for dynamic routes — found by `npm run build`, so the build is now
    part of every phase's checks.
  - Re-running the seed resets the two demo students' reminder opt-in to "on" and
    replaces the seeded mastery history (never anything a student did in the app).
- **Open question:** none.

### Phase 3 (#4) — Instructor home (WF-08) — done
- **Built:** `/instructor` (My courses with sections and enrollment counts, Alerts, review
  queue, term summary) and `/instructor/settings` (alert threshold per section).
- **Schema:** `Section.weakAlertThreshold` (default 40) — migration `section_alert_threshold`.
- **Rules:** `src/lib/alerts.ts` — alert when the Weak share is strictly above the
  threshold; sections under 5 students never alert (the alert is itself a class statistic).
- **Decisions / shortcuts:**
  - "Items need review" only counts proposed concepts for now; later phases add
    generated questions (6), draft grades (17), feedback drafts (19) and insights (12).
  - The wireframe's "This week" card is labelled "This term" (it shows term totals).
  - Course rows link to `/instructor/courses/[id]`, which is built in Phase 4.
  - `src/components/layout/page-placeholder.tsx` is no longer used; left in place
    (CLAUDE.md: ask before deleting files).
- **Open question:** none.

### Phase 4 (#5) — Course setup, sections, roster import (WF-09, first half) — done
- **Built:** `/instructor/courses` (list + create course with one or more sections) and
  `/instructor/courses/[courseId]` (sections with their roster, add a section, import a
  roster CSV). Course pages share a tab bar (`course-tabs.tsx`) that later phases extend.
- **Roster CSV:** header row with `email`, `name` (or `first name` + `last name`) and an
  optional `section`; commas or semicolons. New emails get a student account (that is what
  lets them sign in); instructor emails, unknown sections, bad emails and duplicates are
  skipped and reported with their line number. Re-importing the same file changes nothing.
  Sample file: `samples/roster-sample.csv`.
- **Tests:** `npm run test:db` added — database tests that create a throwaway course
  (`ZZT …`) and users (`@zz-test.schola.test`) and delete them again.
- **Decisions / shortcuts:**
  - A student can be in one section per course; a row that would move them is skipped.
  - No "remove student" or "rename/delete section" in v1 (not required by FR-005/006).
- **Open question:** none.

### Phase 5 (#6) — Resource upload and concept mapping (WF-09, second half) — done
- **Built:** `/instructor/courses/[courseId]/materials` — drop zone / file picker for PDF,
  PPTX, DOCX (up to 100 MB each, optional module or week), list of resources with status,
  and "Extracted concepts": edit name / description / ★ emphasis, merge, remove, add,
  "Publish list". `/api/materials/[materialId]` serves a file to instructors of the course
  and enrolled students only; PDFs open in the browser so `#page=N` jumps to the slide.
- **Schema:** `Material`, `ConceptSource` (migration `materials_concept_sources`).
- **AI (mock):** `src/lib/ai/` — `getAi()` always returns the simulated AI. Concept
  proposals: a file named like a known demo resource gets that resource's concepts and
  slide ranges; otherwise course concepts named in the file name; otherwise three generic
  proposals ("<topic>: core definitions / worked examples / common mistakes") to rename.
- **Seed:** 11 demo lecture PDFs are generated (one page per slide) into
  `uploads/seed/…` and linked to concepts with slide ranges.
- **Config:** `next.config.ts` raises the Server Action and proxy body limits to 110 MB.
  No new environment variable (`UPLOAD_DIR`, `MAX_UPLOAD_MB` were already in `.env.example`).
- **Decisions / shortcuts:**
  - The mock does not read file contents. Page counts are real for PDFs (simple scan) and
    PPTX (slide entries); DOCX has no page count, so its concepts cite page 1.
  - Extraction runs inside the upload request, so "Queued / Processing" are only ever
    seen briefly; "Failed" is shown if extraction throws.
  - Merge and remove are limited to *proposed* concepts (FR-010 says "before publishing");
    published concepts can still be renamed and (un)emphasized.
  - No "delete material" in v1 (not required).
  - PPTX / DOCX files download instead of opening at a slide; only PDFs jump to the page.
- **Second look:** the demo PDFs are verified structurally by a unit test, not visually
  (no PDF renderer on this machine). The upload form itself (browser → Server Action) is
  only covered by the browser checklist; the storage and extraction logic is DB-tested.

### Phase 6 (#7) — Question generation and review queue (WF-10) — done
- **Built:** `/instructor/courses/[courseId]/questions` — "Generate" for a published
  concept, queue with To review / Approved / Rejected tabs, detail panel (difficulty,
  format, options or model answer, explanation, guiding hints, source link), and
  Reject / Edit / Approve / Save and approve. Instructor home now counts generated
  questions in "items need review".
- **Schema:** `Question`, `QuestionOption`, `Hint` (migration `questions_hints`).
- **AI (mock):** six questions per known concept — MCQ + short answer (difficulty 1),
  MCQ + explanation (2), a written/code challenge + a "why is this claim wrong"
  explanation (3) — each tied to a slide of the concept's source. Unknown concepts get
  three template questions built from the concept's name and description.
- **Seed:** 120 questions: 5 per concept approved, 1 per concept left "proposed" (20 in
  the queue). Re-seeding never changes a review decision, options or hints.
- **Rules:** students only ever get APPROVED questions; approving a question approves its
  hints, rejecting withdraws them; an MCQ needs exactly one correct option to be approved.
- **Fixes made in this phase (affect every page):**
  - `getCurrentUser()` now awaits `connection()` first. Without it Next 16 logged
    "unstable value crypto.getRandomValues() while prerendering" on every signed-in page
    in dev (Auth.js creates a random token while reading the session). This predates
    this build (Phase 1 code).
  - Every signed-in page folder now has a one-line `loading.tsx`, so navigation shows a
    placeholder at once; `tests/structure.test.ts` fails if a page is missing one
    (`node scripts/add-loading-files.mjs` creates them).
  - The dev server must be restarted after a schema change (`prisma generate`), because
    it keeps the old database client in memory.
- **Checks per phase now also include:** no errors in the dev server log after the smoke test.
- **Decisions / shortcuts:** no instructor-written questions from scratch (edit a proposal
  instead); code questions are plain text (no syntax highlighting, no execution).
- **Open question:** none.

### Phase 7 (#8) — Understanding check (WF-04) — done
- **Built:** `/student/courses/[courseId]/check` (choose 1–6 topics; weak ones are
  pre-selected) and `/student/check/[sessionId]` (one free-text question per topic with
  its source, live word count up to 300, "Results so far" with Strong / Okay / Weak and a
  short explanation, and a summary when finished). Entry: "Check your understanding" on
  the course page.
- **Schema:** `PracticeSession`, `SessionConcept`, `Attempt` (migration `sessions_attempts`).
- **AI (mock) rating:** compares the answer with the question's model answer — share of
  key terms mentioned gives a 0–100 score; Strong needs every idea (sentence) of the
  model answer covered; answers under 12 words cannot rate above Weak. The feedback
  quotes the first missing idea and names the source to review. Deterministic.
- **Mastery:** each rated answer appends a `MasteryRecord` (source CHECK):
  new = 40% previous + 60% score.
- **Seed:** two finished checks (Sara · IR 1301: Strong / Okay / Weak as in the
  wireframe; Amine · CSC 2302), rated by the same code the app uses.
- **Privacy:** a check can only be read or answered by the student who started it;
  anyone else gets "not found" (tested).
- **Decisions / shortcuts:**
  - One question per selected topic (FR-017 asks for at least one).
  - Answers cannot be edited after submitting; a new check can be started any time.
  - The mock rates wording, not meaning: a correct answer in very different words can be
    under-rated. This is the main thing a real model would improve.
- **Tooling:** `scripts/db-peek.ts` (read-only row viewer for development).
- **Open question:** none.

### Phase 8 (#9) — Assessment import and breakdown (WF-05) — done
- **Built (instructor):** `/instructor/courses/[courseId]/assessments` (list + add) and
  `…/assessments/[assessmentId]` in three steps: 1. import scores CSV, 2. map each
  question to a concept (and set max points), 3. release results.
- **Built (student):** `/student/assessments/[assessmentId]` — score, "Why you lost
  points", and per concept: points lost / max, Strong-Okay-Weak, reason, section average.
  Released results are listed on the course page.
- **Schema:** `AssessmentScore`, `AssessmentFeedback` (migration `assessment_scores_feedback`).
- **Scores CSV:** first row `email, Q1, Q2, …`; optional `max` row; commas or semicolons,
  decimal commas accepted. Columns become questions (matched by label on re-import, so
  the concept mapping is kept). Students outside the section, scores above the maximum
  and bad rows are skipped and reported. Sample: `samples/scores-sample.csv`.
- **Rules:** results reach students only after "Release results", which needs scores and a
  concept for every question; after release, scores and mapping are locked. A student only
  gets their own released result in their own section (tested). The section average and
  the instructor's per-question average are hidden when fewer than 5 students have scores.
- **AI (mock) reason:** only points are known, so the reason follows the share of points
  earned: "All correct" → "Nearly all correct" → "One step mixed up" → "Likely issue:
  <the concept's typical misconception>". Worded as "likely" on purpose.
- **Seed:** 156 scores for the six past quizzes; Amine has 55% on CSC 2302 Quiz 2 (weak on
  nested loops and recursion) and 60% on ACC 2301 Quiz 1 (revenue recognition).
- **Decisions / shortcuts:**
  - The row's last button is "Check understanding" for now; Phase 10 adds "Practice"
    (FR-026) once adaptive practice exists.
  - Releasing an assessment does not change mastery values (FR-028 only names practice).
  - No "undo release" in v1.
- **Open question:** should a released assessment also feed the mastery history?

### Phase 9 (#10) — Guidance: hints, explanations, source links (WF-06) — done
- **Built:** `/student/practice` (concepts of the student's courses with a Practice button,
  sessions to continue, recent sessions) and `/student/practice/[sessionId]` — the WF-06
  screen: difficulty, "Question n / N", source link, the question in its format (multiple
  choice, short answer, explanation, code — FR-012), "Request hint", "Submit", the
  "Ask Schola" panel, the mastery bar and "Open source slide" (FR-025). "Practice" in the
  student menu is now live.
- **Schema:** `HintUsage` (migration `hint_usage`) — which approved hint a student asked
  for, when, and in which session (also feeds FR-032 and FR-059 later).
- **Rules** (`src/lib/practice.ts`, nothing extra is stored — a session's state is derived
  from its attempts):
  - A session asks the concept's approved questions, easiest first, at most 8.
  - A wrong answer gets a guiding question and one more try (FR-023); after a correct
    answer or the second try the question is closed and its explanation, the correct
    option and the source are shown. Before that they are never sent to the page.
  - "Request hint" reveals the next *approved* hint of the question, one at a time, and
    records the use (FR-022). Unapproved hints are never shown (tested).
- **AI (mock):** `rateAnswer` (short answers by key terms, code by the names and keywords
  it uses — the code is not run), `followUp` (guiding question after a wrong answer) and
  `guide` ("Ask Schola"). `guide` refuses requests for the finished answer ("give me the
  answer", "write the code for me", "which option is right" …) and answers with where to
  look instead; it takes a `graded` flag so Phase 16 can reuse it on assignments (FR-024).
  Ask Schola messages are not stored.
- **Seed:** a finished practice session for Amine (CSC 2302 · Nested loops, two hints
  used) and one in progress for Sara (IR 1301 · Security dilemma).
- **Decisions / shortcuts:**
  - Practice is not graded work, but Ask Schola behaves the same there: guidance only.
  - Starting practice on a concept continues an unfinished session on it; "End session"
    closes one early.
  - Difficulty is not adaptive yet and practice does not change mastery: both are Phase 10.
- **Checked in a browser** (signed in as Sara through the normal email link): hint without
  an answer selected, Ask Schola prompt, wrong answer → guiding question and second try,
  correct answer → explanation, source, hint used; no console errors. That found one bug,
  now fixed: Enter in the Ask Schola text field sent the first suggested prompt (the
  prompts and the text field are now two forms).
- **Smoke test:** 58 / 58 on the Phase 9 build. It was not re-run right after that last
  fix (the test servers had been stopped by the system for low memory); the fix is covered
  by the Phase 10 run below.
- **Open question:** none.

### Phase 10 (#11) — Adaptive difficulty (WF-06, WF-03, WF-05) — done
- **Built:**
  - FR-027 — the difficulty goes up one level after 3 correct answers in a row and down
    one level after 2 incorrect answers in a row, within levels 1–3 (`levelAfter` in
    `src/lib/practice.ts`). Every evaluated answer counts, second tries included, and a
    streak starts again once it has moved the level. The next question is an unanswered
    one at the current level, or the nearest level the concept still has questions for.
    The practice screen says which level the student is at, and the explanation after an
    answer says when the level changed.
  - FR-028 — every evaluated practice answer appends a `MasteryRecord` (source PRACTICE):
    the answer counts for a quarter, scaled by the question's difficulty (level 1 can show
    at most 70, level 2 at most 85, level 3 up to 100); a correct answer never lowers the
    value and an incorrect one never raises it (`masteryAfterPractice`).
  - FR-026 — "Practice" buttons on every concept of the course overview (filled for Weak
    concepts) and on the Weak rows of the assessment breakdown, next to "Check understanding".
- **Schema:** no change. The level is derived from the session's answers, never stored.
- **Decisions / shortcuts:**
  - A session starts at level 1 for a student who is Weak on the concept or not rated,
    level 2 for Okay and level 3 for Strong (the mastery they had when the session started).
  - The demo concepts have five approved questions (2 easy, 2 medium, 1 hard), so a
    session still asks all five; the level decides the order. With more approved
    questions a session stops at 8.
  - The seeded practice sessions do not add mastery records, so the seeded six-week
    history and the instructor alerts stay as designed.
- **Checks:** type check, lint, 97 unit tests, 41 database tests, build, and the smoke
  test: 61 / 61 against a production server of this build, no errors in its log.
  The new buttons were not clicked in a browser in this phase (they reuse the Phase 9
  start-practice form, which was).
- **Open question:** none.

### Phase 11 (#12) — Progress, study plan, practice log (WF-03, WF-07) — done
- **Built:**
  - Course overview (WF-03): "Your study plan" — numbered steps (practise the top three
    concepts, re-read the source of the first one, "Recheck understanding") with the
    reason for each concept and a "Re-check" button that opens an understanding check with
    the plan's concepts pre-selected (FR-030). The ★ emphasis marks were already there (FR-011).
  - `/student/progress` (WF-07), per course: "Mastery by concept" (average mastery at the
    end of each of the last six weeks, as a bar chart with a table view), "Concept
    progress" (first → latest value, past measurements with date and source, concepts that
    left Weak highlighted — FR-029), "Practice log" with "Export PDF" (FR-032) and "Checks:
    before and after" (previous and latest check rating per concept, "Repeat the check" —
    FR-031). "Progress" in the student menu is now live.
  - `/student/progress/export` — the signed-in student's whole practice history as a PDF:
    every session with its date, concepts, each answer with its result, and the hints used.
- **Schema:** no change.
- **Rules:**
  - Study plan priority (`src/lib/study-plan.ts`) = weakness (100 − mastery; 50 when not
    rated) + 15 when the instructor emphasizes the concept + up to 30 for an assessment in
    the next 14 days (30 = today, 0 from 14 days on). Strong concepts are left out.
    20 minutes for a Weak concept, 15 otherwise (fixed estimates, not measured).
  - "Improved from Weak" = an earlier measurement was Weak and the current one is Okay
    ("improved from Weak") or Strong ("gap closed").
  - Check comparison = the two most recent check ratings of a concept.
- **Seed:** an earlier understanding check for Sara (IR 1301) and Amine (CSC 2302), 16–17
  days ago, so "before and after" has two ratings to compare.
- **Decisions / shortcuts:**
  - The chart shows one number per week (the average over the course's concepts); the
    per-concept values are in "Concept progress".
  - The practice log on the page shows the eight most recent sessions of all courses; the
    PDF contains everything. No date filter in v1.
  - The PDF is text only (the hand-written writer from Phase 5), checked by tests on its
    content and structure and by the smoke test, not in a PDF viewer.
- **Checks:** type check, lint, 111 unit tests, 46 database tests, build, smoke test
  74 / 74 with no errors in the server log. Looked at in a browser as Sara: chart with
  tooltip, concept progress, practice log, check comparison, study plan.
- **Open question:** none.

### Phase 12 (#13) — Class insights (WF-11) — done
- **Checks:** type check, lint, 122 unit tests, 57 database tests, build, smoke test
  87 / 87 (13 new checks) against a production server of this build, no errors in its log.
  Looked at in a browser as Dr. Benali (signed in through the email link): filters,
  weak-share bars, question evidence with common incorrect answers, "Review evidence"
  excerpts without names, Dismiss → Reopen, the assessment view, the hidden statistics of
  ACC 2301 (4 students); no console errors. "Export CSV" was not downloaded in the
  browser (the smoke test checks its content).
- **Seen in the browser, left as is:** the mock's multiple-choice questions ask "which
  statement is a common mistake?", so a student's *incorrect* choice there is a true
  statement (for example "A single loop over n elements is O(n)"). It is listed correctly
  as an incorrect answer to that question, but read alone in an insight's summary line it
  can look odd. Each excerpt shows the question it answers. Real questions will vary.
- **Fix made in this phase (Phase 8 code):** the student's assessment breakdown read the
  questions without an order, so its concept rows could come back in any order (a database
  test caught it on the final run). `getStudentBreakdown` now orders by question position.
  Database tests and the smoke test were re-run after the fix.
- **Server use:** to save memory, the server is started only for a smoke test or a
  browser look and stopped right after (user's instruction, 2026-11-12).
- **Built:** `/instructor/insights` ("Class insights" in the instructor menu is now live):
  - Filters: course, section, and "based on" current mastery or one assessment (FR-034).
  - "% of section rated weak" per concept. With an assessment chosen: students under 60%
    of a concept's points, plus the average share of points lost per concept (FR-056).
  - "Question evidence": per practice / check question the share of students who got it
    right, the mean attempts per student and the most common incorrect answers (FR-035);
    with an assessment chosen, the average share of points per imported question.
  - "Recurring gaps": proposed misconceptions with "n of m students affected", the most
    common incorrect answer and up to three anonymized excerpts, each with the question
    it answers, behind "Review evidence" on the same page — one action (FR-036, FR-038,
    NFR-16). Accept / Dismiss / Reopen and a free note (FR-037). An accepted insight shows
    the share of students weak on its concept in each successive assessment (FR-061).
  - "Export CSV" (`/instructor/insights/export?course=…`): concept and question statistics
    of the course, without any student data (FR-042).
  - Instructor home: proposed insights count in "items need review".
- **Schema:** `Insight`, `InsightEvidence`, enum `InsightStatus` (migration `class_insights`).
  An insight stores the counts at the time it was generated; evidence rows never store who
  wrote the excerpt.
- **Rules** (`src/lib/insights.ts`):
  - A misconception is proposed for a concept when at least 5 students answered, at least
    3 answered incorrectly and they are at least 30% of those who answered.
  - Counts and excerpts come straight from the stored answers; the AI (mock:
    `nameMisconception`) only words the title. Excerpts: written answers before chosen
    options, one per student, emails and roster names replaced, at most 220 characters.
  - Privacy (NFR-11): every percentage, mean and "common incorrect answer" is hidden when
    the group — or the students who answered a question — is under five. The CSV writes
    "hidden (fewer than 5 students)" instead.
  - "Find recurring gaps" replaces open proposals and never touches accepted or dismissed
    insights; a proposal the answers no longer support is withdrawn.
- **Seed:** `prisma/seed/class-practice.ts` — one short practice session per concept for
  every student except Amine and Sara (125 sessions, 642 answers, typical mistakes of each
  concept, evaluated like in the app; no mastery records) and 11 insights proposed from
  them. "Nested loops" in CSC 2302 is accepted with a note. ACC 2301 (4 students) has none.
- **Decisions / shortcuts:**
  - Insights are per course (all sections together); the section filter only changes the
    two statistics cards.
  - FR-056 says "assignment-level": until assignments exist (Phases 14–18) the per-concept
    "points lost" view works on imported assessments. **To do after Phase 18:** add
    released assignments to the "based on" filter.
  - "Assign practice" from the wireframe belongs to FR-041 and comes with Phase 13.
  - No "Class insights" tab on the course pages; the page is reached from the menu.
  - With an assessment chosen, "% correct" means the average share of the points, because
    imported scores have no right/wrong per answer.
- **Open question:** none.

### Phase 13 (#14) — Student profile and hint history (WF-12) — done
- **Built:** `/instructor/students` ("Students" in the instructor menu is now live):
  - Course and section filter; "Class roster" with each student's number of Weak concepts,
    most weak first.
  - FR-040 — one student's concept profile in the chosen course: every published concept
    with mastery bar, value, Strong / Okay / Weak and the date last measured, weakest first.
  - FR-041 — "Give feedback / assign practice": a concept practice set, a feedback note, or
    both, for the selected student or for a whole section. "Given to …" lists what was
    given, with To do / Started / Done for the selected student, and "Withdraw".
  - FR-059 — "Hint history": the approved hints the student asked for in this course,
    grouped by attempt (practice session) and question, with the time of each request.
  - Student side: "From your instructor" on `/student/practice` (everything) and on the
    student home (practice still to do and notes of the last two weeks, at most three),
    with a Practice / Continue / Practice again button.
  - Entry points: student names in the course roster link to the profile; every class
    insight has "Assign practice", which opens the form on that concept for the section.
- **Schema:** `AssignedPractice` (migration `assigned_practice`): course, optional concept,
  one of section or student, note, who assigned it.
- **Rules** (`src/lib/assigned-practice.ts`):
  - Something must be given: a concept, a note (up to 1000 characters), or both. Only
    published concepts with approved questions can be assigned.
  - Status is derived, never stored: Done once a practice session on the concept with at
    least one answer ended after the practice was assigned; Started while one is open.
  - A student is only opened through a course they are enrolled in, and only that course's
    concepts and hints are shown; an instructor only reaches their own courses (NFR-08).
    A student only sees what was given to them or to their own section (NFR-07).
- **Seed:** `prisma/seed/assigned.ts` — four items: practice with a note for Amine (Done),
  for all of CSC 2302 Section A (To do), for Sara (Started), and a note on its own from
  Dr. Mernissi to Amine in ACC 2301.
- **Decisions / shortcuts:**
  - Profiles are individual records for an authorized instructor, not class statistics, so
    the five-student minimum (NFR-11) does not apply to them.
  - A section assignment is one row for the section: a student who joins later sees it too.
  - "Withdraw" deletes the item; there is no edit. No reminder or email is sent for
    assigned practice — it shows on the student's home and practice pages.
  - The lists show the 20 most recent items.
- **Checks:** type check, lint, 130 unit tests, 68 database tests (11 new), build, smoke
  test 102 / 102 (15 new) against a freshly started production server of this build, no
  errors in its log. Looked at in a browser as Dr. Benali: roster, Amine's profile, hint
  history, then assigned practice on Binary trees with a note (confirmation, "To do") and
  withdrew it again; no console errors from the app. The student side was not opened in a
  browser (covered by the smoke test and database tests).
- **Found when resuming:** the interrupted session had left its server running on port
  3300, so the first smoke run of this session hit that old process. It was stopped, and
  the smoke test was run again on a fresh server; only that second run is counted.
- **Open question:** none.

### Phase 14 (#15) — Assignment creation and setup (WF-13) — done
- **Built:** "Assignments" in the instructor menu is now live.
  - `/instructor/assignments` — the assignments of the instructor's courses (drafts first,
    with Draft / Open / Closed), a course filter, and "Create an assignment": choose the
    course, name it, "Start a draft".
  - `/instructor/assignments/[assignmentId]` — the WF-13 screen. While a draft:
    "Assignment details" (course, name, deadline, section, instructions, the questions
    with type and points, "Save draft", "Publish assignment") and "Resources and
    assessment criteria" (tick the course's resources and concepts — FR-044). Once
    published: the same content read-only, with "Return to draft".
- **Schema:** `Assignment`, `AssignmentQuestion`, `AssignmentMaterial`, `AssignmentConcept`,
  enums `AssignmentStatus` (DRAFT, PUBLISHED) and `AssignmentQuestionType` (WRITTEN, SHORT,
  CODE) — migration `assignments`.
- **Rules** (`src/lib/assignments.ts`):
  - FR-043 — publishing needs a deadline in the future and at least one question; the page
    lists what is missing. A published assignment is locked; "Return to draft" unlocks it.
    Open / Closed is derived from the deadline, never stored.
  - A question has a type, a text and points (0.5 to 1000; 10 when left empty); at most 20
    questions. "Remove" drops a question on the next save.
  - FR-044 — only processed resources and published concepts of the assignment's own
    course can be associated (tested). "Source coverage": the page warns when a chosen
    concept is covered by none of the chosen resources (from the concept ↔ slide mapping
    of Phase 5). The full coverage check is Phase 20.
  - NFR-08 — an assignment of a course the instructor does not teach is "not found"; the
    list only shows own courses.
- **Shared UI kit (first phase under the "no styling in screens" rule):**
  `src/components/shared/layout.tsx` (Stack, Split, Columns, Inline, Toolbar, Text,
  Subheading, Panel, Callout, DetailList, RowText, ExternalLink) and
  `src/components/shared/form.tsx` (TextInput, TextArea, Select, CheckItem). The two new
  screens contain no class names; a structure test keeps it that way for new screens.
- **Seed:** `prisma/seed/assignments.ts` — "Response Paper 2" (IR 1301, open, due in 4
  days), "Problem Set 3" (CSC 2302, closed 2 days ago — for grading in Phase 17), "Café
  case study" (ACC 2301, open, by Dr. Mernissi) and "Lab 4 report" (CSC 1401, draft).
  Re-seeding puts these four back as written (status included).
- **Decisions / shortcuts:**
  - One section per assignment (as in the wireframe); for two sections create two.
  - The course is chosen when the draft is started and cannot change afterwards, because
    the resources and concepts belong to it.
  - One "Add a question" block per save (no JavaScript needed): save, then add the next.
  - After a refused save the form shows the last saved state again, so typed changes are
    lost; the fields carry browser checks (required, lengths, number range) to make that rare.
  - "Define grading criteria" (the wireframe's button) comes with Phase 15. Students see
    published assignments from Phase 16; "Return to draft" must be refused once
    submissions exist (**to do in Phase 16**).
- **Checks:** type check, lint, 143 unit tests, 77 database tests (9 new), build, smoke
  test 116 / 116 (14 new) against a freshly started production server of this build, no
  errors in its log. In a browser as Dr. Benali: list, the seeded draft, then a throwaway
  draft — created, question + deadline + concept added, published (confirmation, coverage
  warning), returned to draft, deleted; no console errors from the app.
- **Found by the checks, fixed:** the title field's example text "Response Paper 2" made
  the co-instructor privacy check fail (now "Homework 3"); "Apply" wrapped under its field
  (new `Toolbar`); the demo deadlines showed 22:59 (the seed now uses the app's time zone
  helper).
- **Open question:** none.

### Phase 15 (#16) — Grading criteria chat (WF-14) — done
- **Built:** `/instructor/assignments/[assignmentId]/criteria` — the WF-14 screen, reached
  from "Define grading criteria" on the assignment page (draft or published):
  - FR-045 — "Grading criteria conversation": Schola asks what a correct answer must
    contain, one question at a time (concepts → evidence or counterargument → mistakes
    that lose points → weight of writing; a code-oriented set when at least half of the
    questions are code). The instructor answers with "Continue criteria chat".
  - FR-047 — every question and answer is kept with the assignment, with author and time,
    and shown in full whenever the page is opened. Messages cannot be edited or deleted.
  - FR-046 — "Approved grading rubric": Schola proposes weighted criteria from the
    instructor's own answers; the instructor edits names, weights and descriptions, ticks
    the required concepts and saves. Only a saved rubric counts as approved.
  - The assignment page shows the approved rubric with its weights ("Review grading
    criteria"), or the button to start.
- **Schema:** `CriteriaMessage` (append-only, ordered by a database sequence),
  `RubricCriterion`, `Assignment.rubricApprovedAt` / `rubricApprovedById`,
  `AssignmentConcept.required`, enum `CriteriaAuthor` — migration `grading_criteria`.
- **Rules:**
  - NFR-13 — the instructor's answer is written to the database on its own, before Schola's
    next question is produced. If that step fails, the answer stays saved and the page
    offers "Ask Schola to continue" (tested by making the simulated AI fail).
  - A rubric has 1–8 named criteria with whole-percent weights that add up to 100.
    Required concepts are chosen among the concepts the assignment is associated with.
  - Approving again replaces the rubric and never touches the conversation. If the
    instructor answers Schola after approving, the rubric is marked "Approved ·
    conversation continued" and the updated proposal can be loaded, but nothing changes
    until it is saved.
  - NFR-08 — the conversation and rubric of a course not taught are "not found".
- **AI (mock):** `nextCriteriaQuestion` and `proposeRubric` in `src/lib/ai/criteria.ts`.
  The proposal uses the instructor's words as the criterion descriptions; default weights
  40 / 30 / 20 / 10 (as in the wireframe); "counterargument" in the evidence answer makes
  it its own criterion; a percentage named for writing ("about 15%") is used and the
  rest is rescaled; required concepts = the linked concepts the instructor named.
- **Seed:** `prisma/seed/criteria.ts` — finished conversations with an approved rubric for
  "Response Paper 2" and "Problem Set 3", and one that has only started ("Café case study").
- **Decisions / shortcuts:**
  - The conversation is started by the button (a form post), not by opening the page, so
    viewing never writes.
  - Criteria can be defined or changed for a draft and for a published assignment.
    **To do in Phase 17:** decide what a rubric change means once draft grades exist.
  - Deleting a draft assignment deletes its conversation with it.
  - One row is offered to add a criterion per save; clearing a name removes a criterion.
  - Publishing is not blocked by a missing rubric; the assignment page says it is missing.
- **Fix to Phase 14 code:** saving a draft now keeps the concept links that stay (it used
  to delete and re-create them), so "required" marks survive a re-save.
- **Shared UI kit:** `ChatMessage`, `WeightRow`, a "wide-narrow" `Columns` variant. The
  criteria screen contains no class names.
- **Checks:** type check, lint, 156 unit tests, 84 database tests (7 new), build, smoke
  test 129 / 129 (13 new) against a freshly started production server of this build, no
  errors in its log. In a browser as Dr. Benali: the seeded conversation and rubric, then
  on a throwaway draft: started the conversation, answered (saved, next question, empty
  answer box), approved the proposed rubric, saw it on the assignment page, deleted the
  draft; no console errors.
- **Found in the browser, fixed:** criterion names were cut off in the narrow rubric card
  (the two cards now share the width equally and the weight field is narrower).
- **Open question:** none.

### Phase 16 (#17) — Student assignments and submission (WF-18) — done
- **Built:** `/student/assignments` ("Assignments" in the student menu is now live):
  - "Your assignments": the published assignments of the student's own sections with
    Active / Submitted / Closed / Not submitted, then "Quizzes and exams" (upcoming and
    released assessments, as in the wireframe).
  - FR-062 — the opened assignment shows the course, due date, points, instructions and
    the linked course resources (each opens the file) before anything is submitted.
  - FR-048 — one answer box per question (word count, 2,000-word limit; monospace for
    code), "Save draft" and "Submit assignment". Answers are accepted strictly before the
    deadline; until then the student can change and submit again. After the deadline the
    student sees their own answers read-only and a note that grades appear once released.
  - FR-022 — "Ask for a guiding hint" reveals the next hint the instructor approved for
    that question, one at a time; the request is recorded and what was typed is saved first.
  - FR-024 — "Ask Schola" on an open assignment answers with guidance only and refuses
    requests to write or solve the work ("Guidance only").
  - Instructor side: a "Guiding hints" field per question on the assignment draft (these
    are the only hints students get on graded work), the approved hints and
    "n of m students submitted" on the published assignment, and hints asked on an
    assignment in the student's hint history (FR-059).
  - Student home: open assignments not yet submitted appear under "Coming up" and get the
    48-hour reminder like assessments.
- **Schema:** `Submission`, `SubmissionAnswer`, `Hint.assignmentQuestionId` — migration
  `submissions`.
- **Rules** (`src/lib/submissions.ts`, `src/server/submissions.ts`):
  - NFR-07 — a student only reaches published assignments of a section they are enrolled
    in and only their own submission; drafts and other courses are "not available".
  - One submission per student and assignment. A save after submitting replaces the
    answers and the work stays submitted. Submitting needs at least one answer.
  - "Return to draft" is refused once a student has saved or submitted work (the to-do
    from Phase 14).
  - No grade or feedback is read on this screen yet: that arrives with the release (Phase 18).
- **Seed:** approved hints on the seeded questions; `prisma/seed/submissions.ts` — seven
  submissions of mixed quality and one draft never handed in for "Problem Set 3" (closed),
  one submission and one draft for "Response Paper 2" (open); two recorded hint requests.
- **Decisions / shortcuts:**
  - Answers are typed text. The wireframe's "attach your file" is not built in v1.
  - Hints for graded work are written by the instructor and count as approved as written;
    the AI does not propose them.
  - The course's "next" on the student pages stays the next assessment (FR-003).
- **Found in the browser, fixed:** "Ask for a guiding hint" saved the draft but answered
  "Assignment not found": a button with its own form action cannot also carry a name and
  value (React replaces them), so the question id was lost. It is now a bound argument of
  the action. No other screen used that pattern. Resource links were also a size too large.
- **Checks:** type check, lint, 165 unit tests, 94 database tests (10 new), build, smoke
  test 146 / 146 (17 new) against a freshly started production server of the final
  build, no errors in its log. In a browser as Amine (signed in through the email link):
  list, open assignment, typed an answer, asked for a hint (shown, button then says no
  more), asked Schola to write the answer (refused), submitted (status Submitted); no
  console errors. The test submission and hint request were removed from the demo data.
- **Open question:** none.


### Phase 17 (#18) — Draft AI grading and review (WF-15) — done
- **Built:** "Grade review" in the instructor menu is now live.
  - `/instructor/grading` — the published assignments of the instructor's courses with how
    far their grading is (Open / Not drafted yet / n of m approved / All approved).
  - `/instructor/grading/[assignmentId]` — the WF-15 screen:
    - FR-049 — after the deadline, "Draft corrections" makes a draft correction and an AI
      score for every submitted submission from the approved rubric. Before the deadline or
      without an approved rubric the page says why it cannot (with a link to the criteria).
    - FR-050 — "Student response with highlighted evidence": each answer as written, the
      passage the draft rests on highlighted in it, and the "AI rationale" naming the
      rubric criterion. The excerpt is always a verbatim part of the student's own answer.
    - FR-051 — "Summarize this answer" adds a short summary under one answer and keeps it.
    - FR-052 — "Instructor review and approval": a final score and a grading comment per
      question, pre-filled with the AI's proposal; "Save changes" keeps it a draft,
      "Approve correction" approves it and opens the next draft. An approved correction is
      locked until "Reopen correction".
    - FR-053 — "AI score • x / 20" and "Final score • y / 20" side by side; the submissions
      list shows both for every student.
  - Instructor home: draft corrections count in "items need review" (first in the list).
- **Schema:** `Grade` (one per submission: DRAFT / APPROVED, generated at, approved at / by)
  and `GradeItem` (one per answer: `aiPoints`, `aiComment`, `rationale`, `excerpt` written
  once; `finalPoints`, `finalComment`, `summary` next to them), enum `GradeStatus` —
  migration `draft_grades`.
- **Rules** (`src/lib/grading.ts`, `src/server/grading.ts`):
  - The AI's points, comment, rationale and excerpt are never changed after drafting; the
    instructor's decision is stored in separate columns (tested). Until revised, the final
    score shown is the AI's.
  - A final score is 0 to the question's maximum (dot or comma, two decimals); every
    question must be there; comments up to 1,500 characters.
  - NFR-13 — an approval is one database transaction: scores, comments, status, time and
    approver are all there on the next read, or none is.
  - NFR-08 — the corrections of a course not taught are "not found"; every change is
    checked against the course, the assignment and the submission together (tested with a
    co-instructor and with a submission of another assignment).
  - Students: no student page reads these tables. Release is Phase 18 (FR-054, FR-055).
  - **Rubric changed after drafting (the to-do from Phase 15):** the page warns and offers
    "Redraft the unapproved corrections". Approved corrections are never redrafted.
- **AI (mock):** `src/lib/ai/grading.ts` — `draftCorrection` gives every rubric criterion a
  level for the answer (accuracy against the required concepts and their typical errors,
  evidence / reasoning, counterargument, typical mistakes, writing; code is checked for
  what the question asks — function name, recursion, base case, "no loop" — without
  running it), points follow the weights in half points, and the criterion that cost the
  most supplies the excerpt and rationale. `summarizeAnswer`: size, opening (and for three
  passages or more the ending) quoted, concepts touched and missing. Deterministic.
- **NFR-05** (35 submissions of up to 2,000 words within 60 minutes): a database test
  drafts 35 corrections of 2,000-word answers; the simulated AI needs well under a second.
  With a real model this becomes a question of API time, to be measured then.
- **Seed:** `prisma/seed/grades.ts` — corrections for the seven submissions of "Problem
  Set 3", made by the same grader the app uses (AI scores 20, 18, 17.5, 13.5, 11, 9 and
  8.5 of 20). Two are approved: Yasmine as drafted (20), Amine with the instructor's own
  score and comment on question 2 (AI 13.5 → final 12.5). Five wait for review.
  Re-seeding puts all seven back as written.
- **Shared UI kit:** `AnswerText` (`src/components/shared/answer-text.tsx`) — an answer
  with a highlighted passage, code in monospace. The two screens contain no class names.
- **Decisions / shortcuts:**
  - Drafting is started by the instructor's button once the deadline has passed (no
    background job in v1), and can be repeated for submissions that have no draft yet.
  - A summary is made once per answer and kept; redrafting a correction drops it.
  - Reopening keeps the instructor's scores and comments.
  - The review opens the first submission that still needs a decision; students are listed
    by name.
- **Found when resuming (the session before was interrupted with the code written but not
  verified), fixed:**
  - The summary of a two-sentence answer quoted both sentences and was longer than the
    answer. Quotes now get a quarter of the answer (60–140 characters), end on a whole
    word, and the ending is only quoted from three passages on.
  - A database test compared a rubric approval stamped "now" with drafts dated after a
    deadline still ahead; the test now dates the approval after the drafts. The app code
    was right.
- **Checks:** type check, lint, 184 unit tests (19 new), 102 database tests (8 new), build,
  smoke test 162 / 162 (16 new) against a freshly started production server of the final
  build, no errors in its log. In a browser as Dr. Benali (signed in through the email
  link) on the build before the summary wording fix: list, Hamza's draft with highlighted
  evidence and code, "Summarize this answer", changed a score and saved (final 8 next to
  AI 8.5), approved (moved to the next draft), opened it again (locked), reopened; no
  console errors. The demo data was then restored by re-seeding.
- **Open question:** none.

### Phase 18 (#19) — Grade approval and release (WF-16) — done
- **Built:**
  - `/instructor/grading/[assignmentId]/release` — the WF-16 screen, reached from "Release
    grades" on the review screen:
    - "Assignment grading status": Received, AI drafts generated, Approved by instructor,
      Awaiting instructor review, Released to students, and "Review remaining n".
    - "Release approved grades and feedback": "n approved items ready", "m drafts remain
      private", what is already released, the students whose approved correction would be
      released with their final score, and "Release approved items" (FR-055).
  - Review screen (WF-15): corrections now show Draft / Approved / Released; a released one
    says when it was released and can no longer be reopened.
  - Student side (`/student/assignments`): once released, the assignment is "Graded" with
    the final score in the list, "Your grade: x / y", the score of every question and
    "Feedback from your instructor" (the approved grading comment) under each answer.
  - Grade review list: "All approved · n to release", "All released". Instructor home:
    "n approved grades to release" in the review queue.
- **Schema:** `Grade.releasedAt`, `Grade.releasedById` — migration `grade_release`, which
  also adds a hand-written check constraint `Grade_released_only_when_approved`
  (`releasedAt IS NULL OR status = 'APPROVED'`).
- **Rules — how FR-054 and NFR-17 are enforced, in three layers:**
  1. One state machine (`nextStage` in `src/lib/grading.ts`): none → draft (AI) →
     approved (instructor) → released (instructor). Released is only reachable from
     approved; whatever the AI does, a grade stays a draft. Unit-tested over every
     stage × action pair ("state-transition tests", the verification named by NFR-17).
  2. The release is one conditional write that only matches approved, unreleased
     corrections of that assignment in that course.
  3. The database refuses a release time on a grade that is not approved, and refuses to
     turn a released grade back into a draft — tested with direct writes.
  - Students read a correction through one function (`releasedGrade` in
    `src/server/submissions.ts`) that returns nothing unless the grade is released, and
    only selects the instructor's final points and comment: the AI's score, comment,
    rationale and excerpt are never sent to a student page (tested).
  - NFR-08: the release page and action of a course not taught are "not found".
- **Decisions / shortcuts:**
  - **A released grade is final in v1:** no reopening, revising or redrafting after the
    student has seen it (same rule as "no undo release" for assessments, Phase 8).
  - Release is per assignment and can be repeated: each release publishes what is approved
    at that moment; earlier release times do not move.
  - No notification or email on release; the student sees "Graded" on the assignments page.
  - "Feedback" is the approved grading comment per question. AI-drafted student-specific
    feedback with its own evidence is Phase 19 (FR-063, FR-064) and must go through the
    same approval and release.
  - Releasing does not change mastery values (as for assessments).
- **Seed:** Amine's approved correction of "Problem Set 3" is released (he sees 12.5 / 20
  with the instructor's comments), Yasmine's is approved and waits for release, five are
  drafts — so WF-16 shows "1 approved item ready · 5 drafts remain private".
- **Shared UI kit:** `CountList` (labelled counts with dividers), `Text tone="inherit"`.
  The release screen contains no class names.
- **Tooling note:** with this Prisma version `prisma migrate dev` does not regenerate the
  client; run `npm run db:generate` after a schema change.
- **Checks:** type check, lint, 188 unit tests (4 new), 104 database tests (2 new), build,
  smoke test 177 / 177 (15 new; three earlier checks moved from Amine to Yasmine / Hamza
  because Amine's grade is now released) against a freshly started production server of
  this build, no errors in its log. In a browser: the release screen as Dr. Benali,
  "Release approved items" on Yasmine's correction (confirmation, counts updated), then as
  Amine the released grade with scores and feedback; no console errors. The demo data was
  restored by re-seeding.
- **Still open from Phase 12:** released assignments in the "based on" filter of class
  insights (FR-056) — done as a follow-up right after this phase, see below.
- **Open question:** should an instructor be able to correct a grade after release (with
  the student seeing that it changed)? Not in v1.

### Follow-up to Phases 12 and 18 — assignment statistics in class insights (FR-056) — done
FR-056 asks for *assignment-level* statistics on the concepts on which students lost marks.
Since Phase 12 this only worked for imported assessments; the to-do is now closed.
- **Built:**
  - Assignment draft (WF-13): every question has "Concept tested (optional)" — one of the
    course's published concepts. The published assignment shows "Concept tested: …". A
    tested concept is also associated with the assignment (FR-044) automatically.
  - Class insights (WF-11): "Based on" also lists the assignments that have at least one
    approved correction ("… · assignment, approved grades"). Choosing one shows, per
    concept, the students under 60% of the concept's points and the average share of the
    points lost, and per question the average share of the points earned.
- **Schema:** `AssignmentQuestion.conceptId` (optional) — migration
  `assignment_question_concept`.
- **Rules:**
  - Only corrections an instructor approved count (released or not), with the
    instructor's final points. AI drafts are not grades and are left out.
  - NFR-11: a concept's percentages are hidden while fewer than five students have an
    approved correction (tested with two).
  - NFR-08: an assignment of another course is ignored (the view falls back to mastery).
- **Seed (changed):** the questions of the four demo assignments name their concept, and
  "Problem Set 3" now has **five approved corrections** (Amine released; Yasmine, Karim,
  Youssef and Imane approved as drafted and ready to release) **and two drafts** (Hamza,
  Mehdi) — five approved corrections are what the statistics need. So the demo shows:
  Grade review "5 of 7 approved", WF-16 "4 approved items ready · 2 drafts remain
  private", instructor home "2 draft corrections" and "4 approved grades to release", and
  class insights for Problem Set 3: Nested loops 2 of 5 students weak, 28% of its points
  lost; Recursion 0 of 5, 19% lost. (The numbers in the Phase 17 and 18 notes above
  describe the seed as it was then.)
- **Limits:** the concept of a question is chosen while the assignment is a draft, like
  everything else about a question; a published assignment without it shows no statistics
  by concept. The trend across assessments (FR-061) and the CSV export still cover
  imported assessments only.
- **Checks:** type check, lint, 188 unit tests, 106 database tests (2 new), build, smoke
  test 183 / 183 (6 new) against a freshly started production server of this build, no
  errors in its log. Not looked at in a browser (the new field uses the same shared
  `Field` / `Select` as "Question type"; the smoke test checks both pages' content).

### Phase 19 (#20) — Feedback review with evidence (WF-19) — done
- **Built:**
  - `/instructor/grading/[assignmentId]/feedback` — the WF-19 screen, reached from "Review
    individual feedback" on the review screen (WF-15) and from the release screen (WF-16):
    - "Feedback review queue": the assignment ("Programming • 7 submissions"), then the
      feedback grouped by kind of issue with its count ("Empty list not handled • 3"), and
      the items of the chosen group with Draft / Approved / Released.
    - FR-063 — "Draft feedback with code evidence" (or "answer evidence"): the line or
      passage the feedback is about, the AI's reason for picking it, and the same passage
      marked inside the student's whole answer, beside the draft comment.
    - FR-064 — the draft comment is an editable field: "Save edited draft" keeps it a draft,
      "Approve feedback" approves it and moves to the next draft. Approved feedback is
      locked until "Reopen feedback". Once edited, the AI's own draft is shown under it.
  - Release screen (WF-16): "Individual feedback" — n approved items ready, n drafts remain
    private, n approved but waiting for their correction, n already released.
  - Student side (WF-18): a released answer shows the passage marked in the student's own
    text and "About the marked passage" with the instructor's approved wording.
  - Grade review list and instructor home: "n feedback drafts".
- **Schema:** `Feedback` (one per graded answer at most: category, excerpt, `aiText` written
  once, `finalText`, DRAFT / APPROVED, approved at / by, released at), enum
  `FeedbackStatus` — migration `feedback_items`, with the hand-written check constraint
  `Feedback_released_only_when_approved`.
- **Rules** (`src/lib/feedback.ts`, `src/server/feedback.ts`, release in `src/server/grading.ts`):
  - Feedback is drafted together with a correction, for every answer that lost points, about
    the passage that cost the most. Full marks or an empty answer: no feedback item.
  - The AI's text is never changed; the instructor's text is stored next to it. Approving
    always stores the text as the instructor left it (1 to 1,000 characters).
  - **FR-054 / NFR-17 for feedback:** it goes out with "Release approved items" only — one
    transaction releases the approved grades, then the approved feedback of released
    grades. So feedback never reaches a student ahead of the grade, unapproved feedback is
    not matched, and the database refuses a release time on a draft (tested with direct
    writes). Feedback approved after its grade was released goes out with the next release.
  - Students read feedback through the same `releasedGrade` function as grades: only the
    marked passage (their own words) and the instructor's text. The AI draft, the category
    and the rationale are never selected for a student page (tested).
  - Released feedback is final, like a released grade.
  - NFR-08: the queue and every change are checked against the course, the assignment and
    the submission together; another instructor gets "not found".
- **AI (mock):** `draftCorrection` now also returns `feedback: { category, text } | null`.
  The category names the issue ("Loop instead of recursion", "Missing base case",
  "Recursion not explained", "Typical error: Time complexity", "No course resource cited" …);
  the text says what is wrong in the passage and what to do about it. Deterministic.
- **Seed:** the seven corrections of "Problem Set 3" carry 13 feedback items: Amine's three
  are released with his grade (one in the instructor's own words), Karim's one is approved
  and waits for the release, nine are drafts. Re-seeding puts them back as written.
- **Decisions / shortcuts:**
  - One feedback item per answer (the passage that cost the most), not one per issue.
  - The category is chosen by the AI and cannot be renamed by the instructor in v1.
  - Redrafting an unapproved correction replaces its feedback too, even feedback that was
    already approved (the answer is being corrected again). Approved corrections and their
    feedback are never redrafted.
  - Feedback can be approved while its correction is still a draft; it then waits ("n
    approved, waiting for their corrections").
  - No bulk "approve all in this group" in v1; each item is read and approved on its own.
- **Found when resuming** (the session before stopped after the schema, the migration and
  the server functions): the screen, its actions, the student side, the seed, the tests and
  the smoke checks were still missing and were built in this session. The simulated AI's
  feedback text reused the grading note written for the instructor ("Check Time
  complexity: keeps constants…"); it now has its own student-facing wording.
- **Found in the browser, fixed:** the right-hand card was titled "Draft feedback …" for
  approved and released items too.
- **Checks:** type check, lint, 195 unit tests (7 new), 110 database tests (4 new), build,
  smoke test 204 / 204 (21 new) against a freshly started production server of the final
  build, no errors in its log. In a browser (signed in through the email link), on the
  build before the title fix: as Amine the released feedback beside the marked passage; as
  Dr. Benali the queue narrowed to "Loop instead of recursion", edited the draft and saved
  (AI draft shown under it), approved (locked, "waits for this student's correction"),
  reopened; no console errors. The demo data was then restored by re-seeding.
- **Open question:** should the instructor be able to rename or merge the AI's categories?

### Phase 20 (#21) — Resource coverage and course chat (WF-17) — done
- **Built:** `/instructor/courses/[courseId]/assistant` — the WF-17 screen, a new
  "Teaching assistant" tab on every instructor course page:
  - "Resource coverage comparison" (FR-057): choose an assignment of the course; for each
    concept it covers, "Assignment topic", "Covered source" (the mapped resources with their
    slide or page range, each opening the file at that page, and "not linked to this
    assignment" where that applies), "Gap identified" and "Suggested improvement" (FR-058),
    plus one line of class evidence for the concept. A summary names the concepts no course
    resource covers. "Review suggested improvements" shows only the concepts with a gap.
  - "Ask Schola about this course" (FR-060): a saved conversation per instructor and
    course. Each answer has a one-line finding, the details, and a link to where the
    evidence can be inspected (class insights on the right work, the coverage comparison,
    Students). One-click questions when the conversation is empty; "Clear conversation".
- **Schema:** `CourseChatMessage` (course, instructor, author, text, headline, link, the
  concept the answer was about; append-only, ordered by a database sequence) — migration
  `course_chat`. The comparison stores nothing: it is computed from the concept ↔ resource
  mapping (Phase 5) and the assignment's resources and concepts (FR-044) on every view.
- **Rules** (`src/lib/coverage.ts`, `src/server/course-assistant.ts`):
  - Gaps, most serious first: **no course resource covers the concept** (the FR-057 list);
    **covered in the course, but by no resource linked to the assignment**; **explained,
    but without applied material** (no exercise, lab, case study, problem set … among its
    resources, recognised by file name). Only processed resources count.
  - The chat answers only from the course's saved data: current mastery per concept, class
    insights that were not dismissed (with their anonymized evidence), the statistics of
    imported assessments and of assignments with approved grades (the same numbers as class
    insights, FR-056), and the coverage gaps.
  - NFR-11: for a course under five students no class number is read at all; the chat says
    the statistics are hidden and still answers about resources. Graded work under five
    students stays "hidden" per piece. No question naming a concept is suggested there.
  - The chat never names a student: a question about one person ("How is Amine doing?",
    "who …", "which students …") is answered with a pointer to Students (WF-12).
  - NFR-08: a course not taught is "not found"; a conversation is read, written and
    cleared only by its own instructor. The question and its answer are saved in one
    transaction; if the AI fails nothing is saved and the page says to ask again.
- **AI (mock):** `src/lib/ai/course-assistant.ts` — `suggestAddition` (FR-058, wording per
  gap kind, naming the typical error from the class insight or the demo catalogue) and
  `answerCourseQuestion` (FR-060): recognises the concept a question names (word forms
  included), questions about resources, earlier graded work ("what about earlier
  assignments?" continues with the concept of the previous answer and shows the trend),
  the weakest concepts, and one person. Every number comes from the facts it is given.
  Deterministic.
- **Seed:** `prisma/seed/course-chat.ts` — Dr. Benali's CSC 2302 conversation from the
  wireframe ("Why are students missing nested-loop complexity?" → "4 of 8 students made this
  error." and a follow-up about earlier work), answered by the same code from the seeded
  statistics. Re-seeding puts these four messages back; messages added in the app stay.
  Demo coverage: Problem Set 3 has one gap (Time complexity: lecture only), Response Paper 2
  two, Café case study one, Lab 4 report none.
- **Shared UI kit:** `TextLink` (in-app text link) and `PromptButton` (a one-click
  question). The screen contains no class names.
- **Decisions / shortcuts:**
  - "Applied material" is judged from the file name; a real model would read the files.
  - The chat recognises a fixed set of question kinds; anything else gets a short list of
    what it can answer. It does not remember more than the last concept discussed.
  - Suggestions are proposals only: nothing is added to the course resources
    automatically; "Add a course resource" opens the materials page.
  - The page shows the 40 most recent chat messages.
- **Checks:** type check, lint, 211 unit tests (16 new), 114 database tests (4 new), build,
  smoke test 218 / 218 (14 new) against a freshly started production server of this build,
  no errors in its log. In a browser as Dr. Benali: the tab, the comparison, the seeded
  conversation, a typed question sent with Enter (answered and saved), "Clear
  conversation", a one-click question; no console errors. The two test messages were then
  removed and the demo data re-seeded.
- **Open question:** should an accepted suggestion be tracked (for example "resource added")
  so the gap shows as handled?

### Phase 21 (#22) — Quality checks across NFR-01 … NFR-18 — done
- **Built (checks, plus the fixes they found):**
  - `npm run smoke` now also: audits every HTML page it opens for accessibility
    (`scripts/a11y-audit.ts`: page language, title, one `<h1>`, unique ids, labelled form
    controls, named buttons and links, image alt text, no positive tabindex); fails when a
    page or file route under `/student`, `/instructor` or `/api/materials` has no check that
    someone without access is refused (found 7, now covered); checks the security headers.
  - `npm run load` (`scripts/load.ts`) — the NFR-03 load test, see below. `LOAD_TRACE=<csv>`
    writes every request with its start time and duration.
  - `scripts/session-cookie.ts` — the demo-account session cookie, shared by smoke and load.
  - Tests: `tests/contrast.test.ts` (theme colours, and NFR-10), `tests/a11y-audit.test.ts`,
    `tests/db/performance.test.ts` (NFR-04), NFR-06 added to the NFR-05 grading test.
- **Fixes found by the checks:**
  - Form field borders were 1.53:1 against the card (WCAG 1.4.11 asks 3:1): the `--input`
    theme token is darker (one place, every field).
  - "Skip to content" link and `<main id="main">` (WCAG 2.4.1); the closed mobile menu is
    hidden from the keyboard and screen readers, not only moved off-screen (2.4.3).
  - Security headers on every response (`next.config.ts`): nosniff, frame DENY, referrer
    policy, permissions policy; HSTS from the production server only.
  - NFR-18: `Feedback.excerpt` duplicated `GradeItem.excerpt` (same key; all 13 rows were
    identical). Column dropped (migration `feedback_excerpt_from_item`); feedback reads the
    passage from its correction.
- **NFR by NFR** (numbers from this build on this machine, simulated AI):
  | NFR | How it is checked | Result |
  |---|---|---|
  | 01, 02 Usability | Observed usability test with first-time users | **Not done here** — needs 5 students and 5 instructors (team task) |
  | 03 Screens ≤ 3 s, 100 users | `npm run load` against `next start` | **Met**: 1,800 screens, 95th percentile 126 ms, slowest 510 ms, 100% within 3 s |
  | 04 300-word feedback ≤ 10 s | DB test: 100 concurrent check answers | **Met**: 95th percentile ~2.1 s (mock AI; a real model adds its own time) |
  | 05 35 corrections ≤ 60 min | DB test: 35 × 2,000 words | **Met**: ~0.5 s (mock AI) |
  | 06 Class report ≤ 60 s | DB test: insights on 35 approved corrections | **Met**: 14 ms |
  | 07, 08 Authorization | Smoke (every protected route has a refusal check) + DB tests per phase | **Met**: 260 / 260 smoke checks |
  | 09 TLS ≥ 1.2 | HSTS header in production; TLS itself is the hosting's job | **Partly**: v1 runs on localhost over HTTP; TLS to be configured at deployment |
  | 10 Password hashing | Test: no password column, no credentials provider | **Met by design**: no passwords stored (email link, 15-minute expiry) |
  | 11 Small groups | DB tests and smoke since Phase 2 (ACC 2301, 4 students) | **Met** |
  | 12 99% availability | Monthly monitoring of production | **Not verifiable in v1** (no production deployment) |
  | 13 No lost writes | DB tests of Phases 15 and 17 (AI fails after the save) | **Met** |
  | 14 WCAG 2.1 AA | Automated audit on 43 pages + contrast test | **Automated part met**; a manual screen-reader / keyboard pass is still a team task |
  | 15 Browsers, ≥ 360 px | Browser / viewport matrix | **Not done here**: Chrome could not be narrowed from this session (window resize and pop-ups had no effect); Firefox, Safari, Edge not available to the agent |
  | 16 Evidence in ≤ 2 actions | Smoke checks of Phases 12, 17, 19 (evidence on the same screen) | **Met** |
  | 17 Approval before release | State-transition tests and DB constraint (Phase 18, 19) | **Met** |
  | 18 Third normal form | Schema review of every model | **Met** after the `Feedback.excerpt` fix; derived values (ratings, status, levels) are never stored |
- **NFR-03 decision (user, 2026-11-13):** an "active user" reads each screen for 5–15 s
  (random, seeded) before opening the next, and the 100 users start within 10 s. The script
  also prints, for information only, the same users with no pause at all: one `next start`
  process then renders ~18–49 screens per second depending on warm-up, and only 54–76% come
  back within 3 s. More traffic than the reference load means more server processes.
  Seen along the way: each screen costs ~60–100 ms of server CPU, mostly rendering (data
  ~12 ms, session ~5 ms); the server grows to ~750 MB under load.
- **NFR-03 recheck after the redesign (2026-11-16), still met.** Same test, default 3
  rounds (1,800 screens, 100 users), each build on a freshly started `next start` server,
  run back to back, other apps closed (background CPU still ~40 % on this machine):
  | Build | Within 3 s | Median · p95 · slowest |
  |---|---|---|
  | `a63c509` (this phase, before any design work) | 100 % | 52 · 138 · 356 ms |
  | `1cdbb9b` (before design v3) | 100 % | 56 · 141 · 363 ms |
  | `be7f5db` (design v3 rolled out) | 100 % | 58 · 150 · 353 ms |
  The three builds are the same within noise; the redesign did not slow the server.
  Earlier the same evening the v3 build failed narrowly (93.8–94.4 % within 3 s): whole-
  server stalls of 7–145 s at random moments, every screen affected, nothing in the server
  or PostgreSQL logs, and one 3-round run of `1cdbb9b` passed at 98.1 % in between. Those
  runs had a busier machine (browser and editor open, a forgotten `next dev` on 3301 in one
  of them) and a server started as a Git Bash background job (`npx next start`); the clean
  runs started it directly (`node node_modules/next/dist/bin/next start`). Treat a failure
  like that as a machine limit and re-run on a quiet machine before suspecting the code.
- **Capacity re-check after the 3D pass (2026-11-17), no regression; rare stalls open.**
  The information-only "capacity" part (100 users, no pause, 600 screens), `LOAD_ROUNDS=1`,
  each run on a freshly built and started `next start`, other apps closed. Alongside each
  run a sampler (every 2 s) recorded a timed request for a static file, PostgreSQL
  `pg_stat_activity` (states, lock waits, idle-in-transaction, oldest query), the server's
  memory and free memory; the last five runs also logged every request over 2 s on the
  server (arrival, headers, finish) and on the client (headers over 2 s, failures).
  | Build | Runs | Within 3 s | p95 · slowest | Screens/s |
  |---|---|---|---|---|
  | `215f962` (before the 3D pass) | 3 | 74.8 · 74.8 · 76.7 % | 5.5–5.8 s · 5.9–6.6 s | 47–50 |
  | `fce1210` (3D Step 3) | 3 | 62.3 · 75.5 · 74.5 % | 5.7–7.6 s · 6.1–9.8 s | 34–47 |
  | `fce1210`, with request logs | 5 | 69.8 · 74.0 · 75.5 · 74.7 · 72.7 % | 5.5–6.7 s · 6.2–7.3 s | 34–47 |
  Same range as Phase 21 (54–76 %); the 3D pass did not slow the server. Under the burst
  every slow request sent its headers within 0.75 s and finished within 7.3 s (one
  process rendering ~100 pages at once); no event-loop pause over 1 s, no response
  closed unfinished, at most 5 queries active, no lock waits, server ≤ 790 MB, ≥ 3.1 GB
  free. The reference load passed in every run (99.8–100 %).
  **Open item — two stalls not explained, both builds:** (1) earlier the same day, the
  `fce1210` capacity part took 505 s: 49.5 % within 3 s, the slowest 5 % about 8 minutes
  (484–487 s), all eventually answered 200, nothing in the server log (no sampler then;
  it ran right after a smoke run on the same server). (2) In the third `215f962` run one
  reference request, `/instructor/insights`, took 332.6 s (answered 200; the run still
  passed at 99.8 %) while the static-file probe stayed ≤ 147 ms and the database was idle:
  the server kept answering everything else, no query was running, memory was fine. Not
  reproduced in the five logged runs. Not in our code as far as these checks reach (no
  external call on that page; the only outside calls, the AI tutor's, have timeouts). Like
  the 2026-11-16 stalls, treat it as this laptop until shown otherwise. **Re-test on the
  real server after deployment** (NFR-12 monitoring): run `npm run load` there, and if a
  stall appears, log request arrival / headers / finish on the server to tell a server-side
  wait from a stalled connection.
- **Found when resuming:** the interrupted session had left its server running on port 3300
  (stopped first). Its smoke run had 8 failures: the 7 routes above, and an audit false
  positive — React streams part of a row link (`<template id="P:n">` filled from
  `<div hidden id="S:n">`), which the audit now resolves like the browser.
  My first version of the load test's random generator started all 100 users in the same
  instant (fixed; it was the cause of an apparent failure at the reference load).
- **Checks:** type check, lint, 218 unit tests, 115 database tests, build, smoke test
  260 / 260 (225 page checks, 43 pages audited) against a freshly started production server,
  no errors in its log; load test as above.
- **Open questions:** who runs the usability tests (NFR-01, NFR-02) and the browser matrix
  (NFR-15) before submission; where v1 is deployed (TLS, NFR-09; monitoring, NFR-12); the
  rare multi-minute request stalls seen under load on this laptop (2026-11-17, above):
  re-test on the deployed server.
