# Schola LMS traceability

This matrix follows the supplied conceptual entity purposes and the live PostgreSQL schema. Service and repository paths are relative to `src/server`. **Identity** and **Workflow** refer to the two scenarios in [tests/lms/workflows.test.ts](tests/lms/workflows.test.ts). **Auth** refers to [tests/auth.test.ts](tests/auth.test.ts).

| Table | Conceptual purpose and relational representation | Feature and SQL operations | Server implementation | UI | Test evidence | Result |
|---|---|---|---|---|---|---|
| `login` | Credentials and access status are separated from personal data. | SELECT username from the AUI identifier, bcrypt hash and active state. | `credentials.ts`, `repositories/identity.ts` | Sign in, Settings | Identity verifies aliases, bcrypt, the development account allowlist, and inactive rejection. Chromium submits institutional identifiers for both roles. | PASS |
| `person` | Common identity shared across role specializations, with one login per person. | JOIN name and account to one role, course or roster record. | `repositories/identity.ts`, `repositories/courses.ts` | Dashboards, Settings, Roster | Identity rejects people with zero or two specializations and returns the fixture name and role-linked data. | PASS |
| `student` | Student-only attributes belong to a one-to-one specialization. | JOIN student number and major for sign-in, profiles, enrollments, and appointments. | `repositories/identity.ts`, `repositories/courses.ts` | Student Settings, Roster, Teaching assistants | Identity retrieves major and role. Workflow enrolls and appoints by student number. | PASS |
| `teacher` | Faculty attributes and ownership use a separate one-to-one specialization. | JOIN instructor role and faculty fields. Courses/questions use teacher foreign keys. | `repositories/identity.ts`, `repositories/courses.ts`, `repositories/questions.ts` | Instructor Settings, My courses, Question bank | Workflow reads instructor role and rejects a different instructor’s writes. | PASS |
| `course_catalog` | Reusable title, description and credits stay independent from individual offerings. | SELECT catalog and INSERT a new code when creating its first offering. | `courses.ts`, `repositories/courses.ts` | My courses and catalog | Workflow creates a catalog entry, reuses its code for a second offering, and reads credits. | PASS |
| `course` | An offering identifies the teacher, term, section and seat capacity for a catalog code. | SELECT scoped offerings, INSERT, UPDATE capacity and archive status. | `access.ts`, `courses.ts`, `repositories/courses.ts` | Course dashboards, Offering settings | Workflow checks ownership, sections, capacity, foreign keys and capacity CHECK rejection. | PASS |
| `enrollment` | Student–offering relationship carries its own seat, status and final course grade. | SELECT roster and student courses, INSERT enrollment, UPDATE seat/status/grade. | `courses.ts`, `repositories/courses.ts` | Roster, My courses, Grades | Workflow rejects duplicate or oversized seats and reads the changed seat and grade. | PASS |
| `course_assistant` | A student’s appointment to an offering has its own job and date range. | SELECT appointments and INSERT/UPDATE the unique student/course record. | `courses.ts`, `repositories/courses.ts` | Teaching assistants | Workflow appoints a student, updates the job/end date, and confirms a single appointment. | PASS |
| `module` | A course has separate chapter records for material and assessment organization. | SELECT modules, INSERT, UPDATE title. | `courses.ts`, `repositories/courses.ts` | Course overview, Modules and resources | Workflow creates two chapters and verifies same-course placement. | PASS |
| `resource` | Professor materials are course-owned independently of module placement. | SELECT scoped details, INSERT, UPDATE title/type/content. | `courses.ts`, `repositories/courses.ts`, `repositories/search.ts` | Resource library, Resource details, Search | Workflow saves a URL and verifies authorized details and search. | PASS |
| `module_resource` | Optional placement permits a course resource to have at most one module. | LEFT JOIN placement, INSERT/UPDATE link, DELETE link to unassign. | `courses.ts`, `repositories/courses.ts` | Course-wide resources, Module editor | Workflow verifies optional placement, same-course assignment, cascade and savepoint recovery. | PASS |
| `assignment` | Assessment details belong to a course offering and have independent type, deadline, and score. | SELECT scoped assignments, INSERT drafts, UPDATE details and publication. | `assignments.ts`, `repositories/assignments.ts` | Assignments and Grade review | Workflow checks draft visibility, point totals, and publishing. | PASS |
| `module_assignment` | Optional module placement is represented independently from the assessment. | LEFT JOIN placement, INSERT/UPDATE link, DELETE link to unassign. | `assignments.ts`, `repositories/assignments.ts` | Course assignments by module | Workflow rejects a foreign module and reads the valid link. | PASS |
| `question` | Stable reusable question identity stores prompt, author, difficulty, points and rubric. | SELECT bank/preview, INSERT and UPDATE editable prompts. | `questions.ts`, `repositories/questions.ts` | Question bank, Preview, Grade review | Workflow searches the bank and uses one question across two assignments. | PASS |
| `mcq_question` | MCQ-only selection mode is stored in its keyed specialization. | SELECT selection mode, INSERT/UPDATE subtype. | `questions.ts`, `repositories/questions.ts`, `submissions.ts` | MCQ editor and student choices | Workflow creates and submits a multiple-answer question. | PASS |
| `short_answer_question` | Short-answer questions carry a model answer in their specialization. | SELECT the model, INSERT/UPDATE subtype. | `questions.ts`, `repositories/questions.ts`, `submissions.ts` | Short-answer editor and review | Workflow edits an answer and grades it against its alternatives. | PASS |
| `essay_question` | Essay-only word bounds are stored independently of the base question. | SELECT bounds, INSERT/UPDATE subtype. | `questions.ts`, `repositories/questions.ts`, `submissions.ts` | Essay editor, Assignment worksheet, Grade review | Workflow rejects too-short text, saves valid text, and releases a manual score. | PASS |
| `question_option` | MCQ choices are one row per option with an independent label and correctness. | SELECT/render options, INSERT and replace options for editable questions. | `repositories/questions.ts`, `questions.ts`, `submissions.ts` | MCQ editor, Questions and Grade review | Workflow tests valid selections, rejects an unrelated option, and checks that the student projection omits correctness. | PASS |
| `accepted_answer` | Each accepted alternate wording has its own row. | SELECT alternatives, INSERT/replace rows in editor, compare normalized text. | `questions.ts`, `repositories/questions.ts`, `submissions.ts` | Accepted alternatives editor | Workflow edits three alternatives and matches a case-insensitive accepted answer. | PASS |
| `assignment_question` | Ordered many-to-many association connects reusable questions to assessments. | JOIN membership/order, INSERT/replace scoped links from builder. | `assignments.ts`, `repositories/assignments.ts`, `repositories/questions.ts` | Assignment builder and Assignment worksheet | Workflow reorders items, rejects duplicates, and reuses a question. | PASS |
| `submission` | Unique enrollment/assessment hand-in owns status and aggregate AI and final scores. | SELECT personal/teacher queues, INSERT in-progress hand-in, UPDATE submission time and grade. | `submissions.ts`, `repositories/submissions.ts` | Hand in assignment, Grades, Grade review | Workflow rejects premature hand-in, invalid grade status and cross-owner writes, then preserves 9.50 after practice. | PASS |
| `attempt` | A submission has numbered per-question answers, retries, times and scores. | SELECT paginated history and aggregates, INSERT numbered answer, UPDATE instructor score. | `submissions.ts`, `repositories/submissions.ts` | Assignment worksheet, Practice, Progress, Grade review | Workflow rejects stale replay, checks draft score privacy, and verifies grade rollback and retry counts. | PASS |
| `attempt_selected_option` | Multiple selected choices belong to an attempt through a composite key. | INSERT selection rows atomically with attempt, JOIN labels for review. | `submissions.ts`, `repositories/submissions.ts` | Student attempt history and Grade review | Workflow saves and reads two selections for one attempt. | PASS |
| `hint_authoring_session` | A question-specific teacher workflow has an independent lifecycle. | SELECT history, INSERT session, UPDATE draft and approval status. | `hints.ts`, `repositories/hints.ts` | Hint authoring and session history | Workflow creates and completes two sessions. | PASS |
| `hint` | Approved progressive advice is reusable across attempts and assignments. | SELECT available levels and approved content, INSERT from reviewed draft. | `hints.ts`, `repositories/hints.ts` | Question preview, Assignment worksheet | Workflow publishes levels 1 and 2 and checks content only appears after the request. | PASS |
| `hint_session_output` | Session output is optional and one-to-one with a generated hint. | LEFT JOIN output, INSERT approval association in the same transaction. | `hints.ts`, `repositories/hints.ts` | Approved hint, Authoring history | Workflow checks completed sessions have linked hints. | PASS |
| `hint_authoring_log` | Conversation turns repeat independently in a session. | SELECT ordered turns, INSERT teacher/assistant entries. | `hints.ts`, `repositories/hints.ts` | Authoring conversation | Workflow verifies sequential turns 1–4. | PASS |
| `hint_request` | A usage event records a submission’s request for a specific hint. | SELECT seen levels and request aggregates; INSERT progressive request. | `hints.ts`, `repositories/hints.ts`, `repositories/analytics.ts` | Reveal hint, Hint usage | Workflow tests progression, reload-safe duplicate request, and exactly two usage events. | PASS |
| `hint_request_attempt` | Usage optionally references one existing attempt for context. | INSERT link when an attempt exists, LEFT JOIN context for before/after comparison. | `hints.ts`, `repositories/hints.ts`, `repositories/analytics.ts` | Hint evidence in Class insights | Workflow verifies a request before an attempt and another linking the wrong answer to a subsequent successful retry. | PASS |
| `hint_feedback` | Teacher assessment of hint quality is independent of student scores. | SELECT reviews for drafts/insights, INSERT rating and comment. | `hints.ts`, `repositories/hints.ts`, `repositories/analytics.ts` | Approved hints and teacher reviews | Workflow records a low rating and verifies the insight count. | PASS |
| `course_statistics` | Course-level metrics have a course FK and independent time series. | SELECT latest snapshot, INSERT calculated course snapshot. | `analytics.ts`, `repositories/analytics.ts` | Course performance | Workflow verifies timestamp, five attempts, calculation, student cohort gating and cross-role access. | PASS |
| `assignment_statistics` | Assessment metrics are keyed to the assignment and generated time. | SELECT by assignment, INSERT calculated snapshot. | `analytics.ts`, `repositories/analytics.ts` | Class insights, Assignments | Workflow verifies timestamp, five attempts, scores and learner visibility. | PASS |
| `module_statistics` | Chapter metrics reflect assessment-to-module placement in a distinct series. | SELECT by module, INSERT calculated snapshot. | `analytics.ts`, `repositories/analytics.ts` | Class insights, Modules | Workflow checks the assignment’s five attempts, average and learner visibility for its module. | PASS |
| `question_statistics` | Question-level time series summarizes attempts across reused assessments. | SELECT by question, INSERT calculated question snapshot. | `analytics.ts`, `repositories/analytics.ts` | Class insights, Questions | Workflow checks three attempts, correct average and learner visibility for the reused MCQ. | PASS |

## Schema verification

A full schema-only `pg_dump` of the populated `lms` was captured before implementation and again after the rollback test suite. The dumps were byte-for-byte identical after removing the randomized `\\restrict` and `\\unrestrict` lines. The normalized SHA-256 is `93f3935451a69aebb351cdb1fce3cf5bf638edbea59f62919b654f9ad14f8d5a`.

Both dumps contained 34 tables, 34 primary keys, 46 foreign keys, 19 unique constraints, and 54 check constraints. Columns, PostgreSQL data types, constraints, ownership, and additional schema objects matched. Test fixtures were rolled back after every scenario.

The production browser smoke check covered the username and password fields, the retired email-link route, anonymous and cross-role redirects, and 25 authenticated pages. Browser role checks used scoped test sessions. The rollback fixture exercised password verification separately.

## Integration QA baseline

| Area | Defect found | Fix and verification |
|---|---|---|
| Sign-in | A Suspense fallback replaced the active form while the page hydrated. A successful login could also land on the cached public home page. | Keep one form mounted, and route the new session directly to the account’s role dashboard. Browser tests submit real credentials from disposable accounts. |
| Session handling | Auth.js could put claims in logs when an expired session was rejected. | Log only the error category. Browser checks cover expired sessions, inactive accounts, logout, anonymous access, and cross-role access. |
| Student results | Progress counted correctness for drafts, and students could not view the stored statistics or reviewed score suggestions. | Keep draft correctness out of personal and snapshot score calculations. Expose reviewed suggestions and dated class snapshots with enrollment and cohort checks. |
| Grading | The review page fetched a question’s answer key separately. Grade preparation loaded full attempt history and option selections. | Fetch answer keys in one batch. Select the latest eligible hand-in attempt per question in SQL. The database suite checks grade precision, retries, and rollback after a partially applied grade. |
| Input and recovery | Text inputs accepted coerced file objects, and the retry button used an obsolete error-boundary callback. | Reject non-text input and use Next.js’s route retry callback. Test URL validation, fixture cascade rollback, and recovery from a connection failure. |
| Hint authorship | Local scaffolds and provider failures could appear as AI-generated work. | Record and display the actual speaker and published-hint source. Unit tests exercise provider failure and malformed output. Database tests verify the stored local provenance. |
| Interface and dependencies | The landing page advertised retired prototype features. The question book overflowed at 320 px. The dependency audit flagged a transitive minimatch version. | Align the copy with retained features and let book controls and contents fit narrow screens. Apply dependency patches within the existing version ranges. |

The browser workflow uses a production build on loopback with disposable accounts and savepoints in one PostgreSQL transaction. Read-only checks on the populated data cover the retained route templates and the four resource types. External resource destinations and the live optional Groq provider require separate verification. The test suite exercises Groq request failures with a stub and verifies the local hint workflow.

### Final QA results

The pre-integration schema, QA baseline, and post-test schema matched after normalizing the dump’s randomized restriction markers. The final fingerprint was `93f3935451a69aebb351cdb1fce3cf5bf638edbea59f62919b654f9ad14f8d5a`. Per-table row counts and content fingerprints matched across all 34 tables and 162,294 rows. The 15 integrity checks returned zero violations. Rollback tests exercised primary-key, unique, foreign-key, NOT NULL and CHECK failures, a fixture-only cascade, and rollback after a grading failure.

| Verification | Result |
|---|---|
| Unit and structure checks | PASS · 8 test files, including auth, Groq fallback, and color contrast |
| PostgreSQL integration | PASS · 3 scenarios against the existing database, including an unavailable connection |
| Browser end-to-end | PASS · 2 scenarios, real fixture credentials, 29 timed portal navigations, and all four resource types |
| Security | PASS · tested CSRF rejection, authentication, expiry, account activation, cross-role and cross-student isolation, input validation, and dependency audit |
| Responsive and accessibility | PASS · Chromium checks at 320, 375, 768, 1024 and 1440 px, labels, keyboard focus and book navigation, plus theme contrast tests |
| Read performance | PASS · 20 observations for each of 10 workloads, up to 36.94 ms p95 for repository reads and 650 ms p95 to a page heading in Chromium. No queued or checked-out clients remained after the concurrent read check. |
| Lint, TypeScript, production build | PASS |
| Live external services and browser coverage | NOT TESTED · live Groq, third-party resource availability, other browser engines, and manual screen-reader testing |

Repository read timings used 14,000 submissions, 75,000 attempts, 39,220 selected options and 4,000 hint requests. These figures describe the local dataset and machine.

## Institutional sign-in and workspace refinement

Sign-in maps an `@aui.ma` identifier to the existing username and verifies the account’s bcrypt hash. The development sample login requires an explicit enable flag, a username allowlist and an independent secret. Two existing students and two existing instructors signed in and logged out in development. Production Chromium used disposable account passwords and checked role redirects, inactive and expired sessions, invalid suffix and password, CSRF rejection, cross-account access and database-error recovery. Successful production fixture sign-ins took 347–535 ms from form submission to the dashboard. The original sample plaintext passwords were unavailable for a like-for-like login benchmark.

The continuously animated background and question book ran in each signed-in tab. The workspace now uses static campus imagery and opaque surfaces. The worksheet renders the active question, uses a grouped query to count answered questions and loads eight attempts at a time. It only queries related module resources, and writes revalidate their destination route. Dashboards surface upcoming deadlines, recent hand-ins, review queues and teaching tools. The mobile menu contains keyboard focus and returns it to its opener. The appearance panel stays within a 320 px viewport.

### Chromium performance comparison

The baseline and final production builds ran through `next start` on loopback with the same sample accounts and course records. Chromium made three document loads on 13 authenticated routes and two public pages for each build. The warm sample uses the second and third load of each route. The sidebar sample uses three clicks per role. Times are milliseconds, and p95 uses the nearest-rank observation.

| Production measure | Baseline p50 / p95 | Final p50 / p95 |
|---|---:|---:|
| Visible heading, all authenticated loads | 623 / 1,067 | 460 / 879 |
| Visible heading, warm authenticated loads | 590 / 907 | 424 / 595 |
| Authenticated time to first byte | 28 / 91 | 20 / 39 |
| Authenticated document load event | 389 / 794 | 227 / 704 |
| Sidebar click to destination heading | 1,106 / 1,180 | 398 / 920 |
| Main-thread work during a 300 ms idle window | 206 / 336 | 6 / 131 |

First loads of the public landing page took 1,118 ms before and 666 ms after. The student dashboard’s first heading took 1,517 ms before and 879 ms after. Its first load transferred 183,117 bytes of JavaScript before and 174,539 bytes after. The instructor dashboard’s first heading varied from 658 ms at baseline to 773 ms on the final run, with warm values of 556 and 320 ms at baseline and 303 and 645 ms in the final run. The final production sweep reported zero unexpected page exceptions. The timing captures the visible result and the completed interaction. A standalone hydration trace was outside these measurements.

Development has a different timing profile. The updated `next dev` sweep measured 592 ms p50 and 1,681 ms p95 to a visible heading on warm authenticated routes. The first measured load per authenticated route took 2,404 ms p50 and 3,316 ms p95. Before the changes, server logs recorded roughly 1.9 s for first student and instructor dashboard requests, and 10.6 s for the first roster request. The initial development browser sweep ended before it produced a complete comparison, so the production comparison is the paired benchmark.

At the database layer, `npm run test:perf` measured each of ten read workloads 20 times on the existing data. Final p95 values were 6.91 ms for student dashboard reads, 4.22 ms for instructor dashboard reads, 3.00 ms for the roster, 2.98 ms for the paginated question bank, 7.57 ms for grading, 23.16 ms for hint analytics and 28.21 ms for student progress and history. The baseline for the slowest workload was 33.53 ms p95. Some read workloads varied upward between runs. The concurrent pool check ended with no waiting or checked-out clients.

### Final verification

| Check | Result |
|---|---|
| Unit and structure, lint, TypeScript, production build | PASS · seven test files and successful lint, type generation, typecheck and build |
| PostgreSQL workflow suite | PASS · three scenarios, including constraint and rollback checks, pagination, and simulated connection failure |
| Production Chromium | PASS · two scenarios, 29 authenticated route navigations, all four resource formats, and persistence checks for teaching and learning forms |
| Browser security and recovery | PASS · institutional credentials, logout, CSRF, expiry, inactive users, course and submission isolation, and recovery after a temporary database failure |
| Responsive and accessibility | PASS · representative public and portal pages at 320, 375, 768, 1024 and 1440 px, including both dashboards in Cedar light and Winter dark. Keyboard navigation, focus return, form labels, appearance persistence and theme contrast passed. |
| AI-assisted learning | PASS · local authoring, ordered history, approved output, hint requests, feedback and mocked provider-failure handling |
| Dependency audit | PASS · zero npm production advisories reported |
| Read performance | PASS · Chromium baseline and repeat production measurement, plus populated PostgreSQL timing and pool checks |
| Live services and other clients | NOT TESTED · live Groq, external resource destinations, other browser engines and manual screen-reader use |

The before and after schema dumps matched after excluding the randomized dump markers. The SHA-256 stayed `93f3935451a69aebb351cdb1fce3cf5bf638edbea59f62919b654f9ad14f8d5a`. All 34 tables, 34 primary keys, 46 foreign keys, 19 unique constraints and 54 check constraints matched. Row counts and content fingerprints matched across all 162,294 rows, and all 15 integrity checks reported zero violations. Browser and service fixtures were rolled back.
