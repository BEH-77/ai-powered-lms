# CLAUDE.md — Schola

See [README.md](README.md) for current setup. The wireframes and requirements below describe the original prototype.

## Project
Schola is an AI-powered learning management system (LMS). It turns professors'
own course materials into adaptive practice for students and shows professors
which concepts their students struggle with.

- Platform: responsive **website only** (no mobile app).
- Users (two roles): **Student** and **Instructor**.
- Group project, CSC 3324 Software Engineering, Al Akhawayn University.

## Where the specs are (local only, ignored by Git)
- Requirements: `docs/Schola_FINAL_Submission.docx`
  (26 user needs UN-01–UN-26, 64 functional requirements FR-001–FR-064,
  18 non-functional requirements, traceability matrix)
- Wireframes: `docs/wireframes/` — 19 PNGs, WF-01 to WF-19
- Figma (live wireframes): https://www.figma.com/design/rvQvma3VqohVkn1mube68G

When building a screen, open its wireframe PNG and check the FRs listed
in the matching GitHub issue.

## Screens
| ID | Screen | Role |
|----|--------|------|
| WF-01 | Sign in | Both |
| WF-02 | Student home | Student |
| WF-03 | Course overview and study plan | Student |
| WF-04 | Understanding check | Student |
| WF-05 | Assessment breakdown | Student |
| WF-06 | Adaptive practice and hints | Student |
| WF-07 | Progress and practice log | Student |
| WF-08 | Instructor home | Instructor |
| WF-09 | Course setup and materials | Instructor |
| WF-10 | Question review queue | Instructor |
| WF-11 | Class insights | Instructor |
| WF-12 | Individual student profile | Instructor |
| WF-13 | Assignment creation and setup | Instructor |
| WF-14 | AI grading criteria chat | Instructor |
| WF-15 | Submission grading and review | Instructor |
| WF-16 | Grade release and feedback | Instructor |
| WF-17 | Resource coverage and course chat | Instructor |
| WF-18 | Student assignments and submission | Student |
| WF-19 | Instructor feedback review | Instructor |

## Rules the system must respect
- AI never writes a student's graded work; on graded tasks it gives
  instructor-approved hints only (FR-022, FR-024).
- AI grades are drafts: nothing reaches a student until an instructor
  approves and releases it (FR-049, FR-054, FR-055).
- Class-wide statistics are hidden for groups of fewer than 5 students (NFR-11).
- Students only see their own data; instructors only their own courses
  (NFR-07, NFR-08).
- Generated questions and feedback cite their source file and page/slide
  (FR-014, FR-025).

## Tech stack
| Layer | Choice |
|-------|--------|
| Language | TypeScript |
| Framework | Next.js (App Router) — front-end and back-end in one app |
| Styling | Tailwind CSS + shadcn/ui |
| Database | Existing PostgreSQL database `lms` |
| Database access | Server-side `pg` repositories and transaction services |
| Sign-in and roles | Auth.js — roles: student, instructor |
| AI | Local hint scaffolds and optional server-side Groq drafting or scoring |
| Course resources | URLs or document text in the existing resource table |

## Workflow
- Repository: https://github.com/Harpouun/schola (private)
- Planning board: GitHub Project "SCHOLA" — one issue per task (#1–#22)
- Never commit directly to `main`. Create a branch per issue, e.g.
  `feature/wf-01-sign-in`, then open a pull request.
- Reference the issue in commits and PRs, e.g. "Closes #2".
- Ask before deleting files or running commands that change many files.
- Never read, print or edit .env. Ask me to check or change values in it.
- Before each command, explain in one plain-English sentence what it does, what it changes (files, database, packages) and whether it can be undone.