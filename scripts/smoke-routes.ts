// The list of pages the smoke test opens, and what each role must get.
// Every phase adds its pages here.

import type { PrismaClient } from "../src/generated/prisma/client";

export type SmokeContext = { db: PrismaClient };

export type Check = {
  label: string;
  path: string;
  /** Demo account email, or "anonymous" for a signed-out visitor. */
  as: string;
  expect: "ok" | "redirect" | "denied";
  /** For "ok": text the page must contain. */
  contains?: string;
  /** Text that must not appear (e.g. another student's data). */
  absent?: string[];
  /**
   * Checks `contains` and `absent` on one page of a book only (the element
   * marked data-page-id="<id>"), e.g. one submission in the grade review book,
   * which shows every submission on the same screen.
   */
  within?: string;
  /** For "redirect": part of the target URL. */
  to?: string;
};

export const AMINE = "amine.tazi@schola.test"; // student: CSC 1401, CSC 2302, ACC 2301
export const SARA = "sara.idrissi@schola.test"; // student: CSC 1401, IR 1301
export const LEILA = "leila.benali@schola.test"; // instructor: all four courses
export const HASSAN = "hassan.mernissi@schola.test"; // instructor: ACC 2301 only
const YASMINE = "yasmine.alaoui@schola.test"; // student: Problem Set 3 approved, not released
const HAMZA = "hamza.bennani@schola.test"; // student: Problem Set 3 still a draft correction
const KARIM = "karim.fassi@schola.test"; // student: Problem Set 3 grade and feedback approved, not released

export async function buildChecks({ db }: SmokeContext): Promise<Check[]> {
  const course = async (code: string) =>
    (await db.course.findUniqueOrThrow({ where: { code }, select: { id: true } })).id;
  const [csc1401, csc2302, acc2301, ir1301] = await Promise.all(
    ["CSC 1401", "CSC 2302", "ACC 2301", "IR 1301"].map(course)
  );
  const sectionB = await db.section.findFirstOrThrow({
    where: { courseId: csc1401, name: "Section B" },
    select: { id: true },
  });
  const lecture = await db.material.findFirstOrThrow({
    where: { courseId: csc2302, fileName: { startsWith: "Lecture 07" } },
    select: { id: true },
  });
  const amine = await db.user.findUniqueOrThrow({ where: { email: AMINE }, select: { id: true } });
  const hamza = await db.user.findUniqueOrThrow({
    where: { email: "hamza.bennani@schola.test" },
    select: { id: true },
  });
  const assignment = async (title: string) =>
    (await db.assignment.findFirstOrThrow({ where: { title }, select: { id: true } })).id;
  const [paper, problemSet, labDraft, cafeCase] = await Promise.all(
    ["Response Paper 2", "Problem Set 3", "Lab 4 report", "Café case study"].map(assignment)
  );
  const amineProblemSet = await db.submission.findUniqueOrThrow({
    where: { assignmentId_studentId: { assignmentId: problemSet, studentId: amine.id } },
    select: { id: true },
  });
  const yasmineProblemSet = await db.submission.findFirstOrThrow({
    where: { assignmentId: problemSet, student: { email: YASMINE } },
    select: { id: true },
  });
  const problemSetFirstQuestion = await db.assignmentQuestion.findFirstOrThrow({
    where: { assignmentId: problemSet, position: 0 },
    select: { id: true },
  });
  const feedbackQueue = `/instructor/grading/${problemSet}/feedback`;

  return [
    // ── Access (Phase 1) ──
    { label: "signed out → sign-in", path: "/student", as: "anonymous", expect: "redirect", to: "/sign-in" },
    { label: "sign-in page", path: "/sign-in", as: "anonymous", expect: "ok", contains: "Welcome back" },
    // ── Design · public landing page ("/") ──
    { label: "landing page for visitors", path: "/", as: "anonymous", expect: "ok", contains: "Practice built from your own courses" },
    { label: "signed-in student skips the landing page", path: "/", as: AMINE, expect: "redirect", to: "/student" },
    { label: "signed-in instructor skips the landing page", path: "/", as: LEILA, expect: "redirect", to: "/instructor" },
    { label: "student blocked from instructor area", path: "/instructor", as: AMINE, expect: "redirect", to: "/student" },
    { label: "instructor blocked from student area", path: "/student", as: LEILA, expect: "redirect", to: "/instructor" },

    // ── Phase 2 · Student home (WF-02) ──
    { label: "student home", path: "/student", as: AMINE, expect: "ok", contains: "Recent grades" },
    { label: "student home lists own courses only", path: "/student", as: AMINE, expect: "ok", contains: "Principles of Accounting", absent: ["Intro to International Relations"] },
    { label: "my courses", path: "/student/courses", as: AMINE, expect: "ok", contains: "Data Structures" },
    { label: "course overview", path: `/student/courses/${csc2302}`, as: AMINE, expect: "ok", contains: "Where you stand" },
    { label: "course not enrolled in is refused", path: `/student/courses/${ir1301}`, as: AMINE, expect: "denied", absent: ["Where you stand"] },
    { label: "student settings", path: "/student/settings", as: AMINE, expect: "ok", contains: "Assessment reminders" },

    // ── Phase 3 · Instructor home (WF-08) ──
    { label: "instructor home", path: "/instructor", as: LEILA, expect: "ok", contains: "My courses" },
    { label: "instructor sees weak alerts", path: "/instructor", as: LEILA, expect: "ok", contains: "weak on Nested loops" },
    { label: "co-instructor sees only own course", path: "/instructor", as: HASSAN, expect: "ok", contains: "Principles of Accounting", absent: ["Data Structures", "weak on"] },
    { label: "instructor settings", path: "/instructor/settings", as: LEILA, expect: "ok", contains: "Weak-concept alerts" },

    // ── Phase 4 · Course setup and roster (WF-09) ──
    { label: "instructor course list", path: "/instructor/courses", as: LEILA, expect: "ok", contains: "Create a course" },
    { label: "course setup", path: `/instructor/courses/${csc2302}`, as: LEILA, expect: "ok", contains: "Import roster (CSV)" },
    { label: "course setup shows the roster", path: `/instructor/courses/${csc2302}`, as: LEILA, expect: "ok", contains: "amine.tazi@schola.test" },
    { label: "co-instructor opens own course", path: `/instructor/courses/${acc2301}`, as: HASSAN, expect: "ok", contains: "Sections and roster" },
    { label: "instructor refused on a course they do not teach", path: `/instructor/courses/${csc2302}`, as: HASSAN, expect: "denied", absent: ["amine.tazi@schola.test", "Import roster"] },
    { label: "student cannot open course setup", path: `/instructor/courses/${csc2302}`, as: AMINE, expect: "redirect", to: "/student" },

    // ── Phase 5 · Materials and concepts (WF-09) ──
    { label: "course materials", path: `/instructor/courses/${csc2302}/materials`, as: LEILA, expect: "ok", contains: "Extracted concepts" },
    { label: "materials list a seeded lecture", path: `/instructor/courses/${csc2302}/materials`, as: LEILA, expect: "ok", contains: "Lecture 07 - Algorithm analysis.pdf" },
    { label: "materials refused to another instructor", path: `/instructor/courses/${csc2302}/materials`, as: HASSAN, expect: "denied", absent: ["Extracted concepts"] },
    { label: "instructor opens a course file", path: `/api/materials/${lecture.id}`, as: LEILA, expect: "ok", contains: "%PDF-1.4" },
    { label: "enrolled student opens a course file", path: `/api/materials/${lecture.id}`, as: AMINE, expect: "ok", contains: "%PDF-1.4" },
    { label: "student not enrolled cannot open the file", path: `/api/materials/${lecture.id}`, as: SARA, expect: "denied", absent: ["%PDF"] },
    { label: "other instructor cannot open the file", path: `/api/materials/${lecture.id}`, as: HASSAN, expect: "denied", absent: ["%PDF"] },
    { label: "signed-out visitor cannot open the file", path: `/api/materials/${lecture.id}`, as: "anonymous", expect: "redirect", to: "/sign-in" },

    // ── Phase 6 · Question review queue (WF-10) ──
    { label: "question review queue", path: `/instructor/courses/${csc2302}/questions`, as: LEILA, expect: "ok", contains: "Generated questions" },
    { label: "queue shows a proposed question with its source", path: `/instructor/courses/${csc2302}/questions`, as: LEILA, expect: "ok", contains: "Source:" },
    { label: "approved questions tab", path: `/instructor/courses/${csc2302}/questions?filter=APPROVED`, as: LEILA, expect: "ok", contains: "multiple choice" },
    { label: "question edit form", path: `/instructor/courses/${csc2302}/questions?filter=APPROVED&edit=1`, as: LEILA, expect: "ok", contains: "Save and approve" },
    { label: "question queue refused to another instructor", path: `/instructor/courses/${csc2302}/questions`, as: HASSAN, expect: "denied", absent: ["Generated questions"] },
    { label: "home shows questions waiting for review", path: "/instructor", as: LEILA, expect: "ok", contains: "generated questions" },

    // ── Phase 7 · Understanding check (WF-04) ──
    { label: "choose topics for a check", path: `/student/courses/${csc2302}/check`, as: AMINE, expect: "ok", contains: "Choose your topics" },
    { label: "check refused for a course not enrolled in", path: `/student/courses/${ir1301}/check`, as: AMINE, expect: "denied", absent: ["Choose your topics"] },
    { label: "finished check shows ratings", path: "/student/check/seed-check-sara-ir-1", as: SARA, expect: "ok", contains: "Check complete" },
    { label: "another student's check is refused", path: "/student/check/seed-check-sara-ir-1", as: AMINE, expect: "denied", absent: ["Check complete", "Results so far"] },
    { label: "own check opens", path: "/student/check/seed-check-amine-dsa-1", as: AMINE, expect: "ok", contains: "Results so far" },

    // ── Phase 8 · Assessment import and breakdown (WF-05) ──
    { label: "instructor assessment list", path: `/instructor/courses/${csc2302}/assessments`, as: LEILA, expect: "ok", contains: "Add an assessment" },
    { label: "instructor assessment detail", path: `/instructor/courses/${csc2302}/assessments/seed-quiz-csc-2302-quiz-2`, as: LEILA, expect: "ok", contains: "Map questions to concepts" },
    { label: "assessment detail refused to another instructor", path: `/instructor/courses/${csc2302}/assessments/seed-quiz-csc-2302-quiz-2`, as: HASSAN, expect: "denied", absent: ["Map questions"] },
    { label: "assessment detail refused through the wrong course", path: `/instructor/courses/${acc2301}/assessments/seed-quiz-csc-2302-quiz-2`, as: HASSAN, expect: "denied", absent: ["Map questions"] },
    { label: "student sees own released result", path: "/student/assessments/seed-quiz-csc-2302-quiz-2", as: AMINE, expect: "ok", contains: "Why you lost points" },
    { label: "released result shows 55% and the section average", path: "/student/assessments/seed-quiz-csc-2302-quiz-2", as: AMINE, expect: "ok", contains: "55%", absent: ["Hidden"] },
    { label: "small section hides the section average (FR-021)", path: "/student/assessments/seed-quiz-acc-2301-quiz-1", as: AMINE, expect: "ok", contains: "Hidden" },
    { label: "result of a section the student is not in is refused", path: "/student/assessments/seed-quiz-csc-2302-quiz-2", as: SARA, expect: "denied", absent: ["Why you lost points"] },
    { label: "unreleased assessment is refused to students", path: "/student/assessments/seed-quiz-csc-2302-quiz-3", as: AMINE, expect: "denied", absent: ["Why you lost points"] },
    { label: "course page lists released results", path: `/student/courses/${csc2302}`, as: AMINE, expect: "ok", contains: "Assessment results" },

    // ── Phase 9 · Practice, hints and guidance (WF-06) ──
    { label: "practice home lists own concepts only", path: "/student/practice", as: AMINE, expect: "ok", contains: "Nested loops", absent: ["Security dilemma", "Realism"] },
    { label: "finished practice shows its summary", path: "/student/practice/seed-practice-amine-nested-loops-1", as: AMINE, expect: "ok", contains: "Practice complete" },
    { label: "closed question shows the explanation", path: "/student/practice/seed-practice-amine-nested-loops-1?result=seed-pattempt-amine-nested-loops-1-1", as: AMINE, expect: "ok", contains: "Explanation" },
    { label: "closed question links to its source slide (FR-025)", path: "/student/practice/seed-practice-amine-nested-loops-1?result=seed-pattempt-amine-nested-loops-1-1", as: AMINE, expect: "ok", contains: "Open source slide" },
    { label: "used hints are listed with the answer", path: "/student/practice/seed-practice-amine-nested-loops-1?result=seed-pattempt-amine-nested-loops-1-1", as: AMINE, expect: "ok", contains: "Hints you used" },
    { label: "another student's practice is refused", path: "/student/practice/seed-practice-amine-nested-loops-1", as: SARA, expect: "denied", absent: ["Practice complete", "Nested loops"] },
    { label: "another student's answer review is refused", path: "/student/practice/seed-practice-amine-nested-loops-1?result=seed-pattempt-amine-nested-loops-1-1", as: SARA, expect: "denied", absent: ["Explanation"] },
    { label: "own practice session opens with Ask Schola", path: "/student/practice/seed-practice-sara-security-dilemma-1", as: SARA, expect: "ok", contains: "does not write graded work" },
    { label: "instructor cannot open student practice", path: "/student/practice", as: LEILA, expect: "redirect", to: "/instructor" },

    // ── Phase 10 · Adaptive difficulty (WF-06, WF-03, WF-05) ──
    { label: "course overview offers practice per concept (FR-026)", path: `/student/courses/${csc2302}`, as: AMINE, expect: "ok", contains: 'name="conceptId"' },
    { label: "assessment breakdown offers practice on weak concepts (FR-026)", path: "/student/assessments/seed-quiz-csc-2302-quiz-2", as: AMINE, expect: "ok", contains: 'name="conceptId"' },
    { label: "practice home shows current mastery ratings", path: "/student/practice", as: AMINE, expect: "ok", contains: "Weak" },

    // ── Phase 11 · Progress, study plan and practice log (WF-03, WF-07) ──
    { label: "course overview shows the study plan (FR-030)", path: `/student/courses/${csc2302}`, as: AMINE, expect: "ok", contains: "Your study plan" },
    { label: "study plan starts with the weakest emphasized concept", path: `/student/courses/${csc2302}`, as: AMINE, expect: "ok", contains: "emphasized by your instructor" },
    { label: "study plan ends with a re-check", path: `/student/courses/${csc2302}`, as: AMINE, expect: "ok", contains: "Recheck understanding" },
    { label: "progress page shows weekly mastery (FR-029)", path: `/student/progress?course=${csc2302}`, as: AMINE, expect: "ok", contains: "Mastery by concept" },
    { label: "progress highlights concepts that left Weak (FR-029)", path: `/student/progress?course=${csc2302}`, as: AMINE, expect: "ok", contains: "improved from Weak" },
    { label: "progress lists past measurements", path: `/student/progress?course=${csc2302}`, as: AMINE, expect: "ok", contains: "Past measurements" },
    { label: "progress compares repeated checks (FR-031)", path: `/student/progress?course=${csc2302}`, as: AMINE, expect: "ok", contains: "Checks: before and after" },
    { label: "practice log lists own sessions only", path: "/student/progress", as: AMINE, expect: "ok", contains: "Nested loops", absent: ["Security dilemma", "Realism"] },
    { label: "progress ignores a course the student is not in", path: `/student/progress?course=${ir1301}`, as: AMINE, expect: "ok", contains: "Mastery by concept", absent: ["Realism", "International Relations"] },
    { label: "practice history exports as a PDF (FR-032)", path: "/student/progress/export", as: AMINE, expect: "ok", contains: "%PDF-1.4" },
    { label: "the export contains the student's own sessions only", path: "/student/progress/export", as: AMINE, expect: "ok", contains: "Nested loops", absent: ["Security dilemma", "Sara"] },
    { label: "instructor cannot export a practice history", path: "/student/progress/export", as: LEILA, expect: "redirect", to: "/instructor" },
    { label: "signed-out visitor cannot export a practice history", path: "/student/progress/export", as: "anonymous", expect: "redirect", to: "/sign-in" },

    // ── Phase 12 · Class insights (WF-11) ──
    { label: "class insights page", path: `/instructor/insights?course=${csc2302}`, as: LEILA, expect: "ok", contains: "Class performance insights" },
    { label: "insights show the share rated weak by concept (FR-034)", path: `/instructor/insights?course=${csc2302}`, as: LEILA, expect: "ok", contains: "% of section rated weak" },
    { label: "insights show question statistics (FR-035)", path: `/instructor/insights?course=${csc2302}`, as: LEILA, expect: "ok", contains: "attempts per student" },
    { label: "insights list a misconception with its evidence (FR-036, FR-038)", path: `/instructor/insights?course=${csc2302}`, as: LEILA, expect: "ok", contains: "Review evidence" },
    { label: "accepted insight is compared across assessments (FR-061)", path: `/instructor/insights?course=${csc2302}`, as: LEILA, expect: "ok", contains: "Across assessments" },
    { label: "insights never name a student", path: `/instructor/insights?course=${csc2302}`, as: LEILA, expect: "ok", contains: "anonymized excerpt", absent: ["Amine", "amine.tazi", "@schola.test"] },
    { label: "assessment filter shows where marks were lost (FR-056)", path: `/instructor/insights?course=${csc2302}&assessment=seed-quiz-csc-2302-quiz-2`, as: LEILA, expect: "ok", contains: "of the points lost on average" },
    { label: "a section under five students shows no statistics (NFR-11)", path: `/instructor/insights?course=${csc1401}&section=${sectionB.id}`, as: LEILA, expect: "ok", contains: "Hidden to protect privacy", absent: ["% correct"] },
    { label: "co-instructor only gets own course in class insights", path: `/instructor/insights?course=${csc2302}`, as: HASSAN, expect: "ok", contains: "Principles of Accounting", absent: ["Nested loops", "Data Structures", "Review evidence"] },
    { label: "student cannot open class insights", path: "/instructor/insights", as: AMINE, expect: "redirect", to: "/student" },
    { label: "course statistics export as CSV (FR-042)", path: `/instructor/insights/export?course=${csc2302}`, as: LEILA, expect: "ok", contains: "Concept statistics", absent: ["@schola.test"] },
    { label: "CSV export is refused for a course not taught", path: `/instructor/insights/export?course=${csc2302}`, as: HASSAN, expect: "denied", absent: ["Concept statistics"] },
    { label: "home counts insights waiting for review", path: "/instructor", as: LEILA, expect: "ok", contains: "proposed insights" },

    // ── Phase 13 · Student profile, assigned practice and hint history (WF-12) ──
    { label: "students page", path: `/instructor/students?course=${csc2302}`, as: LEILA, expect: "ok", contains: "Class roster" },
    { label: "roster lists the students of the course only", path: `/instructor/students?course=${csc2302}`, as: LEILA, expect: "ok", contains: "Amine Tazi", absent: ["Sara Idrissi"] },
    { label: "student profile shows concept mastery (FR-040)", path: `/instructor/students?course=${csc2302}&student=${amine.id}`, as: LEILA, expect: "ok", contains: "last measured" },
    { label: "profile shows the hint history by attempt (FR-059)", path: `/instructor/students?course=${csc2302}&student=${amine.id}`, as: LEILA, expect: "ok", contains: "requested in" },
    { label: "profile lists what the student was given (FR-041)", path: `/instructor/students?course=${csc2302}&student=${amine.id}`, as: LEILA, expect: "ok", contains: "Given to Amine Tazi" },
    { label: "practice can be assigned to a student or a section (FR-041)", path: `/instructor/students?course=${csc2302}&student=${amine.id}`, as: LEILA, expect: "ok", contains: "Everyone in Section A" },
    { label: "a student is not opened through a course they do not take (FR-040)", path: `/instructor/students?course=${ir1301}&student=${amine.id}`, as: LEILA, expect: "ok", contains: "not enrolled in this course", absent: ["Amine Tazi", "Hint history"] },
    { label: "co-instructor gets no profile data of a course not taught (NFR-08)", path: `/instructor/students?course=${csc2302}&student=${amine.id}`, as: HASSAN, expect: "ok", contains: "Principles of Accounting", absent: ["Nested loops", "Recursion", "Data Structures"] },
    { label: "student cannot open student profiles (NFR-07)", path: `/instructor/students?course=${csc2302}&student=${amine.id}`, as: SARA, expect: "redirect", to: "/student" },
    { label: "signed-out visitor cannot open student profiles", path: "/instructor/students", as: "anonymous", expect: "redirect", to: "/sign-in" },
    { label: "course roster links to the student profile", path: `/instructor/courses/${csc2302}`, as: LEILA, expect: "ok", contains: "open learning profile" },
    { label: "insights offer to assign practice (FR-041)", path: `/instructor/insights?course=${csc2302}`, as: LEILA, expect: "ok", contains: "Assign practice" },
    { label: "student sees assigned practice and notes (FR-041)", path: "/student/practice", as: AMINE, expect: "ok", contains: "From your instructor" },
    { label: "student home shows open work from the instructor", path: "/student", as: AMINE, expect: "ok", contains: "for your whole section" },
    { label: "another student's feedback note stays private (NFR-07)", path: "/student/practice", as: SARA, expect: "ok", contains: "From your instructor", absent: ["revenue recognition", "instead of multiplying"] },

    // ── Phase 14 · Assignment creation and setup (WF-13) ──
    { label: "assignments page", path: "/instructor/assignments", as: LEILA, expect: "ok", contains: "Create an assignment" },
    { label: "assignments of all taught courses are listed (FR-043)", path: "/instructor/assignments", as: LEILA, expect: "ok", contains: "Problem Set 3" },
    { label: "assignments can be filtered by course", path: `/instructor/assignments?course=${ir1301}`, as: LEILA, expect: "ok", contains: "Response Paper 2", absent: ["Problem Set 3", "Lab 4 report"] },
    { label: "draft shows the assignment form (FR-043)", path: `/instructor/assignments/${labDraft}`, as: LEILA, expect: "ok", contains: "Publish assignment" },
    { label: "draft offers the course's resources and concepts (FR-044)", path: `/instructor/assignments/${labDraft}`, as: LEILA, expect: "ok", contains: "Lab sheet 4", absent: ["Reading 4", "Lecture 07"] },
    { label: "draft says what is missing before publishing", path: `/instructor/assignments/${labDraft}`, as: LEILA, expect: "ok", contains: "Set a submission deadline." },
    { label: "published assignment shows its questions and deadline (FR-043)", path: `/instructor/assignments/${cafeCase}`, as: LEILA, expect: "ok", contains: "Return to draft" },
    { label: "published assignment lists its resources and concepts (FR-044)", path: `/instructor/assignments/${paper}`, as: LEILA, expect: "ok", contains: "Liberal institutionalism" },
    { label: "closed assignment is marked closed", path: `/instructor/assignments/${problemSet}`, as: LEILA, expect: "ok", contains: "Closed" },
    { label: "co-instructor only lists own course's assignments (NFR-08)", path: "/instructor/assignments", as: HASSAN, expect: "ok", contains: "Café case study", absent: ["Problem Set 3", "Response Paper 2", "Lab 4 report"] },
    { label: "co-instructor opens the assignment of the course taught", path: `/instructor/assignments/${cafeCase}`, as: HASSAN, expect: "ok", contains: "Café case study" },
    { label: "co-instructor cannot open an assignment of a course not taught (NFR-08)", path: `/instructor/assignments/${problemSet}`, as: HASSAN, expect: "denied", absent: ["sum_list"] },
    { label: "student cannot open instructor assignments (NFR-07)", path: `/instructor/assignments/${paper}`, as: SARA, expect: "redirect", to: "/student" },
    { label: "signed-out visitor cannot open instructor assignments", path: "/instructor/assignments", as: "anonymous", expect: "redirect", to: "/sign-in" },

    // ── Phase 15 · Grading criteria chat (WF-14) ──
    // ── Ask AI tutor (off by default; conversations readable by the course's instructors) ──
    { label: "assignment page offers Ask AI for students, off by default", path: `/instructor/assignments/${paper}`, as: LEILA, expect: "ok", contains: "Turn on Ask AI" },
    { label: "Ask AI conversations page for the course's instructor", path: `/instructor/assignments/${paper}/ai`, as: LEILA, expect: "ok", contains: "Ask AI conversations" },
    { label: "co-instructor of another course cannot read Ask AI conversations (NFR-08)", path: `/instructor/assignments/${paper}/ai`, as: HASSAN, expect: "denied", absent: ["sara.idrissi@schola.test", "Sara"] },
    { label: "student cannot open the Ask AI conversations page", path: `/instructor/assignments/${paper}/ai`, as: SARA, expect: "redirect", to: "/student" },
    { label: "no Ask AI panel on an assignment where it is off", path: `/student/assignments?open=${paper}`, as: SARA, expect: "ok", contains: "Ask Schola", absent: ["Your question for Ask AI"] },
    { label: "Ask AI panel in a practice session", path: "/student/practice/seed-practice-sara-security-dilemma-1", as: SARA, expect: "ok", contains: "Your question for Ask AI" },
    { label: "criteria page", path: `/instructor/assignments/${paper}/criteria`, as: LEILA, expect: "ok", contains: "Grading criteria conversation" },
    { label: "criteria conversation starts with Schola's question (FR-045)", path: `/instructor/assignments/${paper}/criteria`, as: LEILA, expect: "ok", contains: "Which concepts must a strong answer contain?" },
    { label: "the instructor's answers are kept for review (FR-047)", path: `/instructor/assignments/${paper}/criteria`, as: LEILA, expect: "ok", contains: "Use assigned readings and one counterargument." },
    { label: "approved rubric is shown with its criteria (FR-046)", path: `/instructor/assignments/${paper}/criteria`, as: LEILA, expect: "ok", contains: "Counterargument" },
    { label: "criteria page lists the required concepts (FR-046)", path: `/instructor/assignments/${paper}/criteria`, as: LEILA, expect: "ok", contains: "A correct answer must show this concept." },
    { label: "criteria page says when the rubric was approved", path: `/instructor/assignments/${problemSet}/criteria`, as: LEILA, expect: "ok", contains: "by Dr. Leila Benali" },
    { label: "an assignment without a conversation offers to start one (FR-045)", path: `/instructor/assignments/${labDraft}/criteria`, as: LEILA, expect: "ok", contains: "Start the conversation" },
    { label: "a started conversation waits for the instructor's answer", path: `/instructor/assignments/${cafeCase}/criteria`, as: HASSAN, expect: "ok", contains: "Continue criteria chat" },
    { label: "assignment page shows the approved rubric (FR-046)", path: `/instructor/assignments/${paper}`, as: LEILA, expect: "ok", contains: "Review grading criteria" },
    { label: "draft offers to define the grading criteria (FR-045)", path: `/instructor/assignments/${labDraft}`, as: LEILA, expect: "ok", contains: "Define grading criteria" },
    { label: "co-instructor cannot open the criteria of a course not taught (NFR-08)", path: `/instructor/assignments/${paper}/criteria`, as: HASSAN, expect: "denied", absent: ["Counterargument", "assigned readings"] },
    { label: "student cannot open grading criteria (NFR-07)", path: `/instructor/assignments/${paper}/criteria`, as: SARA, expect: "redirect", to: "/student" },
    { label: "signed-out visitor cannot open grading criteria", path: `/instructor/assignments/${paper}/criteria`, as: "anonymous", expect: "redirect", to: "/sign-in" },

    // ── Phase 16 · Student assignments and submission (WF-18) ──
    { label: "student assignments page", path: "/student/assignments", as: AMINE, expect: "ok", contains: "Course assignments" },
    { label: "student sees only published assignments of own sections (NFR-07)", path: "/student/assignments", as: AMINE, expect: "ok", contains: "Café case study", absent: ["Response Paper 2", "Lab 4 report"] },
    { label: "open assignment shows instructions and due date (FR-062)", path: `/student/assignments?open=${cafeCase}`, as: AMINE, expect: "ok", contains: "Read the café case study first." },
    { label: "open assignment links its course resources (FR-062)", path: `/student/assignments?open=${cafeCase}`, as: AMINE, expect: "ok", contains: "Chapter 3 - Accrual accounting" },
    { label: "open assignment can be submitted (FR-048)", path: `/student/assignments?open=${cafeCase}`, as: AMINE, expect: "ok", contains: "Submit assignment" },
    { label: "graded work offers approved hints and guidance only (FR-022, FR-024)", path: `/student/assignments?open=${cafeCase}`, as: AMINE, expect: "ok", contains: "Ask for a guiding hint", absent: ["Ask when the cafe actually delivers"] },
    { label: "closed assignment shows the student's own answers only (NFR-07)", path: `/student/assignments?open=${problemSet}`, as: AMINE, expect: "ok", contains: "What you handed in", absent: ["call stack overflows", "Submit assignment"] },
    { label: "no grade is shown before release (FR-054)", path: `/student/assignments?open=${problemSet}`, as: YASMINE, expect: "ok", contains: "once your instructor has reviewed and released them", absent: ["Your grade:", "Score:", "Feedback from your instructor"] },
    { label: "assignment of another course cannot be opened (NFR-07)", path: `/student/assignments?open=${paper}`, as: AMINE, expect: "ok", contains: "Assignment not available", absent: ["Realists and liberal institutionalists"] },
    { label: "draft assignment is hidden from students", path: `/student/assignments?open=${labDraft}`, as: AMINE, expect: "ok", contains: "Assignment not available", absent: ["reads ten grades"] },
    { label: "saved draft is kept, another student's submission stays private (NFR-07)", path: `/student/assignments?open=${paper}`, as: SARA, expect: "ok", contains: "Draft saved", absent: ["climate negotiations"] },
    { label: "student home lists the open assignment under coming up", path: "/student", as: AMINE, expect: "ok", contains: "Café case study" },
    { label: "instructor sees how many students submitted", path: `/instructor/assignments/${problemSet}`, as: LEILA, expect: "ok", contains: "7 of 8 students submitted" },
    { label: "instructor sees the approved hints of a question (FR-022)", path: `/instructor/assignments/${problemSet}`, as: LEILA, expect: "ok", contains: "Approved hint 1" },
    { label: "hint history includes hints asked on an assignment (FR-059)", path: `/instructor/students?course=${csc2302}&student=${hamza.id}`, as: LEILA, expect: "ok", contains: "Assignment · Problem Set 3" },
    { label: "instructor cannot open student assignments", path: "/student/assignments", as: LEILA, expect: "redirect", to: "/instructor" },
    { label: "signed-out visitor cannot open student assignments", path: "/student/assignments", as: "anonymous", expect: "redirect", to: "/sign-in" },

    // ── Phase 17 · Draft AI grading and review (WF-15) ──
    { label: "grade review page", path: "/instructor/grading", as: LEILA, expect: "ok", contains: "Evidence-backed grading, instructor-controlled" },
    { label: "grade review lists how far each assignment is", path: "/instructor/grading", as: LEILA, expect: "ok", contains: "5 of 7 approved" },
    { label: "review screen opens a draft correction (FR-049)", path: `/instructor/grading/${problemSet}`, as: LEILA, expect: "ok", contains: "Student response with highlighted evidence" },
    { label: "draft shows the excerpt's rationale (FR-050)", path: `/instructor/grading/${problemSet}`, as: LEILA, expect: "ok", contains: "AI rationale:" },
    { label: "an answer can be summarized (FR-051)", path: `/instructor/grading/${problemSet}`, as: LEILA, expect: "ok", contains: "Summarize this answer" },
    { label: "a draft can be revised and approved (FR-052)", path: `/instructor/grading/${problemSet}`, as: LEILA, expect: "ok", contains: "Approve correction" },
    { label: "AI score is kept next to the instructor's final score (FR-053)", path: `/instructor/grading/${problemSet}?s=${amineProblemSet.id}`, as: LEILA, expect: "ok", contains: "AI score • 13.5 / 20" , within: amineProblemSet.id },
    { label: "approved correction shows the final score and can be reopened", path: `/instructor/grading/${problemSet}?s=${amineProblemSet.id}`, as: LEILA, expect: "ok", contains: "Final score • 12.5 / 20" , within: amineProblemSet.id },
    { label: "approved correction is locked until reopened", path: `/instructor/grading/${problemSet}?s=${yasmineProblemSet.id}`, as: LEILA, expect: "ok", contains: "Reopen correction", absent: ["Approve correction"] , within: yasmineProblemSet.id },
    { label: "no drafts before the deadline (FR-049)", path: `/instructor/grading/${paper}`, as: LEILA, expect: "ok", contains: "Draft corrections are made after the submission deadline.", absent: ["Approve correction"] },
    { label: "instructor home counts draft corrections to review", path: "/instructor", as: LEILA, expect: "ok", contains: "2 draft corrections" },
    { label: "co-instructor sees no grading of courses not taught (NFR-08)", path: "/instructor/grading", as: HASSAN, expect: "ok", contains: "Grade review", absent: ["Problem Set 3", "Response Paper 2"] },
    { label: "co-instructor cannot open corrections of a course not taught (NFR-08)", path: `/instructor/grading/${problemSet}?s=${amineProblemSet.id}`, as: HASSAN, expect: "denied", absent: ["Amine Tazi", "AI score"] },
    { label: "student cannot open grade review (NFR-07)", path: `/instructor/grading/${problemSet}`, as: AMINE, expect: "redirect", to: "/student" },
    { label: "signed-out visitor cannot open grade review", path: `/instructor/grading/${problemSet}`, as: "anonymous", expect: "redirect", to: "/sign-in" },
    { label: "a draft correction is not shown to the student (FR-054)", path: `/student/assignments?open=${problemSet}`, as: HAMZA, expect: "ok", contains: "What you handed in", absent: ["Your grade:", "Score:", "typical error", "AI score"] },

    // ── Phase 18 · Grade approval and release (WF-16) ──
    { label: "release page", path: `/instructor/grading/${problemSet}/release`, as: LEILA, expect: "ok", contains: "Assignment grading status" },
    { label: "release page counts what is ready (FR-055)", path: `/instructor/grading/${problemSet}/release`, as: LEILA, expect: "ok", contains: "4 approved items ready" },
    { label: "release page says drafts stay private (FR-054)", path: `/instructor/grading/${problemSet}/release`, as: LEILA, expect: "ok", contains: "2 drafts remain private" },
    { label: "release page lists the approved correction and offers the release", path: `/instructor/grading/${problemSet}/release`, as: LEILA, expect: "ok", contains: "Release approved items", absent: ["Hamza Bennani"] },
    { label: "release page shows what is already released", path: `/instructor/grading/${problemSet}/release`, as: LEILA, expect: "ok", contains: "1 already released" },
    { label: "review screen links to the release (FR-055)", path: `/instructor/grading/${problemSet}`, as: LEILA, expect: "ok", contains: "Release grades (4 ready)" },
    { label: "a released grade is final for the instructor", path: `/instructor/grading/${problemSet}?s=${amineProblemSet.id}`, as: LEILA, expect: "ok", contains: "A released grade is final.", absent: ["Reopen correction", "Approve correction"] , within: amineProblemSet.id },
    { label: "nothing to release before any approval", path: `/instructor/grading/${paper}/release`, as: LEILA, expect: "ok", contains: "0 approved items ready" },
    { label: "instructor home counts approved grades to release", path: "/instructor", as: LEILA, expect: "ok", contains: "4 approved grades to release" },
    { label: "student sees the released final score (FR-055)", path: `/student/assignments?open=${problemSet}`, as: AMINE, expect: "ok", contains: "Your grade: 12.5 / 20" },
    { label: "student sees the instructor's feedback, not the AI draft (FR-053, FR-054)", path: `/student/assignments?open=${problemSet}`, as: AMINE, expect: "ok", contains: "Feedback from your instructor", absent: ["AI score", "AI rationale", "13.5", "typical error"] },
    { label: "completed work leaves the due list", path: "/student/assignments", as: AMINE, expect: "ok", contains: "Assignments due", absent: ["Problem Set 3"] },
    { label: "grades list shows the released assignment score", path: "/student/grades", as: AMINE, expect: "ok", contains: "12.5 / 20", absent: ["Café case study", "13.5"] },
    { label: "submitted work awaiting release stays on Grades", path: "/student/grades", as: YASMINE, expect: "ok", contains: "Awaiting a grade" },
    { label: "co-instructor cannot open the release of a course not taught (NFR-08)", path: `/instructor/grading/${problemSet}/release`, as: HASSAN, expect: "denied", absent: ["Yasmine Alaoui", "approved item"] },
    { label: "student cannot open the release page (NFR-07)", path: `/instructor/grading/${problemSet}/release`, as: AMINE, expect: "redirect", to: "/student" },
    { label: "signed-out visitor cannot open the release page", path: `/instructor/grading/${problemSet}/release`, as: "anonymous", expect: "redirect", to: "/sign-in" },

    // ── Phase 19 · Feedback review with evidence (WF-19) ──
    { label: "feedback review queue", path: feedbackQueue, as: LEILA, expect: "ok", contains: "Verify, edit and release individual responses" },
    { label: "queue starts with the assignment and its submissions", path: feedbackQueue, as: LEILA, expect: "ok", contains: "Programming • 7 submissions" },
    { label: "queue is grouped by kind of issue", path: feedbackQueue, as: LEILA, expect: "ok", contains: "Empty list not handled • 3" },
    { label: "draft feedback is shown beside the passage it is about (FR-063)", path: feedbackQueue, as: LEILA, expect: "ok", contains: "Passage the feedback is about" },
    { label: "code feedback is shown beside the line it is about (FR-063)", path: `${feedbackQueue}?category=${encodeURIComponent("Loop instead of recursion")}`, as: LEILA, expect: "ok", contains: "Line the feedback is about" },
    { label: "draft feedback can be edited before approval (FR-064)", path: feedbackQueue, as: LEILA, expect: "ok", contains: "Save edited draft" },
    { label: "draft feedback can be approved (FR-064)", path: feedbackQueue, as: LEILA, expect: "ok", contains: "Approve feedback" },
    { label: "queue can be narrowed to one kind of issue", path: `${feedbackQueue}?category=${encodeURIComponent("Loop instead of recursion")}`, as: LEILA, expect: "ok", contains: "for v in values:", absent: ["Karim Fassi", "Imane Lahlou"] },
    { label: "released feedback is final for the instructor", path: `${feedbackQueue}?open=${amineProblemSet.id}.${problemSetFirstQuestion.id}`, as: LEILA, expect: "ok", contains: "Released feedback is final.", absent: ["Approve feedback", "Reopen feedback"] },
    { label: "the AI draft is kept beside the instructor's edited text", path: `${feedbackQueue}?open=${amineProblemSet.id}.${problemSetFirstQuestion.id}`, as: LEILA, expect: "ok", contains: "AI draft, kept unchanged: A typical error with Time complexity" },
    { label: "review screen links to the feedback queue", path: `/instructor/grading/${problemSet}`, as: LEILA, expect: "ok", contains: "Review individual feedback (9 to review)" },
    { label: "grade review lists feedback drafts", path: "/instructor/grading", as: LEILA, expect: "ok", contains: "9 feedback drafts" },
    { label: "release page counts approved feedback (FR-064)", path: `/instructor/grading/${problemSet}/release`, as: LEILA, expect: "ok", contains: "1 approved feedback item ready" },
    { label: "release page says feedback drafts stay private (FR-054)", path: `/instructor/grading/${problemSet}/release`, as: LEILA, expect: "ok", contains: "9 feedback drafts remain private" },
    { label: "instructor home counts feedback drafts", path: "/instructor", as: LEILA, expect: "ok", contains: "9 feedback drafts" },
    { label: "student sees released feedback beside the passage (FR-063)", path: `/student/assignments?open=${problemSet}`, as: AMINE, expect: "ok", contains: "About the marked passage" },
    { label: "student reads the instructor's wording, not the AI draft (FR-064)", path: `/student/assignments?open=${problemSet}`, as: AMINE, expect: "ok", contains: "so the costs multiply", absent: ["A typical error with", "AI draft", "AI rationale"] },
    { label: "approved feedback is not shown before release (FR-054)", path: `/student/assignments?open=${problemSet}`, as: KARIM, expect: "ok", contains: "once your instructor has reviewed and released them", absent: ["About the marked passage", "Make sure the function also works"] },
    { label: "co-instructor cannot open the feedback of a course not taught (NFR-08)", path: feedbackQueue, as: HASSAN, expect: "denied", absent: ["Hamza Bennani", "Approve feedback"] },
    { label: "student cannot open the feedback queue (NFR-07)", path: feedbackQueue, as: AMINE, expect: "redirect", to: "/student" },
    { label: "signed-out visitor cannot open the feedback queue", path: feedbackQueue, as: "anonymous", expect: "redirect", to: "/sign-in" },

    // ── Phase 20 · Resource coverage and course chat (WF-17) ──
    { label: "course teaching assistant", path: `/instructor/courses/${csc2302}/assistant`, as: LEILA, expect: "ok", contains: "Inspect content gaps using evidence" },
    { label: "course pages have a teaching assistant tab", path: `/instructor/courses/${csc2302}`, as: LEILA, expect: "ok", contains: "Teaching assistant" },
    { label: "coverage compares an assignment's concepts with the resources (FR-057)", path: `/instructor/courses/${csc2302}/assistant`, as: LEILA, expect: "ok", contains: "Lecture 07 - Algorithm analysis, slides 4–9" },
    { label: "coverage names the gap it found (FR-057)", path: `/instructor/courses/${csc2302}/assistant`, as: LEILA, expect: "ok", contains: "Explained, but without applied material" },
    { label: "coverage suggests an addition to the resources (FR-058)", path: `/instructor/courses/${csc2302}/assistant`, as: LEILA, expect: "ok", contains: "Add an applied example on Time complexity" },
    { label: "suggested improvements can be reviewed on their own (FR-058)", path: `/instructor/courses/${csc2302}/assistant?assignment=${problemSet}&show=gaps`, as: LEILA, expect: "ok", contains: "Add a course resource", absent: ["Exercise sheet 4, pages 4–5"] },
    { label: "course chat shows the saved conversation (FR-060)", path: `/instructor/courses/${csc2302}/assistant`, as: LEILA, expect: "ok", contains: "4 of 8 students made this error." },
    { label: "course chat answers from earlier graded work (FR-060)", path: `/instructor/courses/${csc2302}/assistant`, as: LEILA, expect: "ok", contains: "2 of 5 students were weak on Nested loops in Problem Set 3." },
    { label: "course chat links to the anonymized evidence (NFR-16)", path: `/instructor/courses/${csc2302}/assistant`, as: LEILA, expect: "ok", contains: "View 3 highlighted, anonymized answers", absent: ["Amine Tazi", "Hamza Bennani"] },
    { label: "small course offers no class-statistics question (NFR-11)", path: `/instructor/courses/${acc2301}/assistant`, as: HASSAN, expect: "ok", contains: "Café case study", absent: ["Why are students missing", "4 of 8 students"] },
    { label: "a conversation belongs to its instructor", path: `/instructor/courses/${acc2301}/assistant`, as: LEILA, expect: "ok", contains: "Ask Schola about this course", absent: ["4 of 8 students made this error."] },
    { label: "co-instructor cannot open the assistant of a course not taught (NFR-08)", path: `/instructor/courses/${csc2302}/assistant`, as: HASSAN, expect: "denied", absent: ["Problem Set 3", "made this error"] },
    { label: "student cannot open the course assistant (NFR-07)", path: `/instructor/courses/${csc2302}/assistant`, as: AMINE, expect: "redirect", to: "/student" },
    { label: "signed-out visitor cannot open the course assistant", path: `/instructor/courses/${csc2302}/assistant`, as: "anonymous", expect: "redirect", to: "/sign-in" },

    // ── FR-056 follow-up · assignment statistics in class insights ──
    { label: "class insights offer a graded assignment as basis (FR-056)", path: `/instructor/insights?course=${csc2302}`, as: LEILA, expect: "ok", contains: "Problem Set 3 · Section A · assignment, approved grades" },
    { label: "class insights show the concepts on which marks were lost in an assignment (FR-056)", path: `/instructor/insights?course=${csc2302}&assessment=assignment:${problemSet}`, as: LEILA, expect: "ok", contains: "28% of the points lost on average" },
    { label: "assignment statistics count approved grades only", path: `/instructor/insights?course=${csc2302}&assessment=assignment:${problemSet}`, as: LEILA, expect: "ok", contains: "2 of 5 students" },
    { label: "an assignment of another course is ignored in class insights (NFR-08)", path: `/instructor/insights?course=${acc2301}&assessment=assignment:${problemSet}`, as: HASSAN, expect: "ok", contains: "Class performance insights", absent: ["Problem Set 3", "of the points lost"] },
    { label: "assignment page shows the concept a question tests (FR-056)", path: `/instructor/assignments/${problemSet}`, as: LEILA, expect: "ok", contains: "Concept tested: Nested loops" },
    { label: "assignment draft offers the concept tested per question (FR-056)", path: `/instructor/assignments/${labDraft}`, as: LEILA, expect: "ok", contains: "Concept tested (optional)" },

    // ── Phase 21 · every protected route refuses someone (NFR-07, NFR-08) ──
    { label: "instructor cannot open the student course list", path: "/student/courses", as: LEILA, expect: "redirect", to: "/instructor" },
    { label: "signed-out visitor cannot open student progress", path: "/student/progress", as: "anonymous", expect: "redirect", to: "/sign-in" },
    { label: "instructor cannot open student settings", path: "/student/settings", as: LEILA, expect: "redirect", to: "/instructor" },
    { label: "student cannot open the instructor course list", path: "/instructor/courses", as: AMINE, expect: "redirect", to: "/student" },
    { label: "assessments of a course not taught are refused (NFR-08)", path: `/instructor/courses/${csc2302}/assessments`, as: HASSAN, expect: "denied", absent: ["Add an assessment", "Quiz 2"] },
    { label: "student cannot open the grade review list", path: "/instructor/grading", as: SARA, expect: "redirect", to: "/student" },
    { label: "signed-out visitor cannot open instructor settings", path: "/instructor/settings", as: "anonymous", expect: "redirect", to: "/sign-in" },
  ];
}
