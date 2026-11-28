# Schola

Schola helps students study professor-provided material, work through assignments, review mistakes, and retry questions with progressive hints. Instructors manage course offerings, prepare questions and hints, review submissions, and study performance snapshots.

## Run locally

1. Install the project dependencies with `npm ci`.
2. Copy `.env.example` to `.env`. Set `PGHOST`, `PGPORT`, `PGDATABASE=lms`, and `PGUSER` to your own PostgreSQL username. Use the PostgreSQL role that owns or can read and update your existing `lms` tables. If the connection requires a password, set `PGPASSWORD` in the file. The example leaves it blank for local setups that connect without one.
3. Set `AUTH_SECRET` to a unique secret generated with `openssl rand -base64 32`. Set `AUTH_URL` to the address you use in the browser.
4. Start `npm run dev` and open [http://localhost:3000](http://localhost:3000).

Use the existing populated `lms` database on your machine. The application connects to the `public` schema. Installation and startup run no database setup, migrations, or seeds. The PostgreSQL pool prefers the project’s `.env` settings when present, including an explicitly empty password, so unrelated PostgreSQL defaults from your shell do not select another database.

For production performance, run `npm run build` and then `npm run start -- --hostname 127.0.0.1`. Development compiles routes when you first open them.

## Sign in

Enter your AUI identifier as `username@aui.ma` and your password. Schola uses the part before `@` to look up the existing `login.username` and keeps the account’s stored contact email intact. Auth.js verifies the stored bcrypt hash and issues an encrypted session cookie. Schola checks `login.is_active` and requires the associated person to have exactly one specialization. Students land on `/student` and teachers land on `/instructor`. Protected pages and write actions recheck the account and apply course or enrollment ownership.

Local sample sign-in can use a private demonstration password on the loopback development server. In `.env`, set `SCHOLA_DEMO_LOGIN=1`, put the chosen active sample usernames in the comma-separated `SCHOLA_DEMO_ACCOUNTS` allowlist, and set `SCHOLA_DEMO_PASSWORD` to a separate random secret of at least 20 characters. Restart `npm run dev`, then enter the institutional identifier and your configured demo password in the browser. Production verifies the stored bcrypt password. The sample hashes pass format checks, and their original plain-text passwords are unknown.

## Workflows

- **Students** open their enrolled offerings, study chapter resources, submit individual answers and an assignment hand-in, reveal approved hints in order, retry completed work, and review final grades and progress. The question navigator loads the active answer form and paginates attempt history. Historical class snapshots are available for enrolled offerings with at least five enrolled students.
- **Instructors** create offerings from the shared catalog, manage rosters, seats, final course grades and student teaching assistant appointments, place materials and assessments in modules, build reusable questions, review answers, and release final scores. Published questions are protected from edits that would change existing work.
- **Hint authoring** keeps a teacher’s conversation, draft and approved hint together. Teacher ratings and comments inform later drafts. Instructors can see hint usage and paired before/after attempts in Class insights.
- **Class insights** shows the latest stored snapshot for each course, assignment, module and question, including its timestamp. A new snapshot includes valid attempts, an average of normalized scores on handed-in work, and a success rate over available teacher scores, objective checks or AI estimates. The threshold for scored answers is 70%. Question snapshots combine reuse across that instructor’s offerings.
- **AI** uses a local draft scaffold by default. To use Groq for hint drafts, teaching follow-ups and essay estimates, set `AI_MODE=groq`, `GROQ_API_KEY` and `GROQ_MODEL`. It submits the relevant prompt and content to the configured service. Instructors review every published hint and set final grades. An essay can be handed in and graded when an AI estimate is unavailable.

The prototype’s email links, notifications, imported assessment grades, local file uploads, standalone tutor/class chat, legacy concept mastery, and separate assigned-practice and feedback records relied on structures absent from `lms`. Assignments, linked course resources, progressive hints, attempt history and performance snapshots cover the supported learning workflows. Resources use links or document text stored in `resource.content`.

## PostgreSQL architecture

The original Prisma models represented a different application schema. Schola now uses one server-only `pg.Pool` per process, parameterized repository queries under `src/server/repositories`, and transactional services under `src/server`. Service operations enforce course, enrollment, question, hint and attempt relationships across tables. Advisory write locking coordinates multi-table changes, and table locking protects explicit integer ID allocation from concurrent inserts. Schola uses the existing foreign keys, uniqueness constraints, numeric precision, separate relationship tables and UTC timestamp conventions. Editing draft questions and changing module or assignment placement can replace dependent rows. There is no application operation that deletes a course, enrollment, assignment, submitted work or historical hint.

A pending hand-in has `submission.status = 'Submitted'` with `submitted_at` empty until the student hands it in. The latest attempt per question by the hand-in timestamp is what the teacher grades. Later practice attempts remain in the history. Grading and snapshot writes use the existing score and statistics fields.

See [LMS-TRACEABILITY.md](LMS-TRACEABILITY.md) for all 34 tables, implementations, tests and schema verification.

## Safe checks

```sh
npm run lint
npm run typecheck
npm test
npm run test:db
npm run build
```

The database suite expects the existing populated `lms`. It validates identities and runs the repository and service workflows inside transactions that always roll back. It uses disposable fixtures and never executes DDL. The production build fetches Schola’s existing Google Fonts and uses Tailwind’s PostCSS integration with webpack.

Run `npm run test:browser` after building. It starts a loopback-only server and tests sign-in, role boundaries, retained pages, and form submissions. It creates disposable identities and uses PostgreSQL savepoints inside an outer transaction that rolls back when the test ends. Install Chromium with `npx playwright install chromium` or point `SCHOLA_CHROMIUM` at a local Chromium executable.

Run `npm run test:perf` to time repository reads on the populated data. To check relationships and compare sample data without exporting records, run `psql -d lms -v ON_ERROR_STOP=1 -f scripts/lms-integrity.sql` with your local PostgreSQL connection settings.
