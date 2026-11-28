import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, test } from "node:test";
import { hash } from "bcryptjs";
import { createServer } from "node:net";
import { Pool } from "pg";
import { pool, query, rollbackFixture, transaction } from "@/lib/db";
import { authenticate } from "@/server/credentials";
import { generateCourseSnapshots } from "@/server/analytics";
import { changeComposition, manageAssignment } from "@/server/assignments";
import { createOffering, editOffering, manageAssistant, manageEnrollment, manageModule, manageResource } from "@/server/courses";
import { addAuthoringReply, draftHint, publishHint, rateHint, requestHint, startAuthoring } from "@/server/hints";
import { manageQuestion } from "@/server/questions";
import { handIn, releaseGrade, saveAttempt } from "@/server/submissions";
import { findCredential, findProfile } from "@/server/repositories/identity";
import { hintUsage, hintUsageDetail, learnerSnapshots, snapshots, taughtStudents } from "@/server/repositories/analytics";
import { studentAssignment, studentAssignments, teacherAssignment, teacherAssignments } from "@/server/repositories/assignments";
import { courseDetails, findEnrollment, findResource, listAssistants, listCatalog, listCourses, listModules, listResources, listRoster } from "@/server/repositories/courses";
import { availableHints, conversation, feedback, hintLevelsForAssignment, listHints, sessions } from "@/server/repositories/hints";
import { assignmentOutline, assignmentQuestions, questionBank, teacherQuestion } from "@/server/repositories/questions";
import { searchSchola } from "@/server/repositories/search";
import { attemptPageSize, attemptsFor, completedQuestions, pendingReview, questionAttemptPage, studentAttemptHistory, studentProgress, teacherSubmissions } from "@/server/repositories/submissions";

after(() => pool.end());

function form(fields: Record<string, string | number | (string | number)[]>) {
  const values = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    for (const item of [value].flat()) values.append(key, String(item));
  }
  return values;
}

test("lms identity resolves one specialization and bcrypt credentials without mail or account writes", async () => {
  await rollbackFixture(async () => {
    const profileId = -1 - randomBytes(3).readUIntBE(0, 3);
    const suffix = Math.abs(profileId).toString();
    const username = `fixture_${suffix}`;
    const email = `fixture.${suffix}@example.test`;
    const fixturePassword = randomBytes(20).toString("hex");
    await query("INSERT INTO login (login_id,email,username,password_hash) VALUES ($1,$2,$3,$4)",
      [profileId, email, username, await hash(fixturePassword, 4)]);
    await query(
      `INSERT INTO person (per_id,login_id,per_fname,per_lname,name_origin,date_of_birth,phone)
       VALUES ($1,$1,'Test','Fixture','International','2001-01-01',$2)`,
      [profileId, "+" + suffix.padStart(12, "9")],
    );
    assert.equal(await findProfile(profileId), null);
    await query("INSERT INTO student (per_id,student_number,std_major) VALUES ($1,$2,'Testing')", [profileId, "T" + suffix]);
    const profile = await findProfile(profileId);
    assert.equal(profile?.major, "Testing");
    assert.equal(profile.name, "Test Fixture");
    assert.equal(await findCredential(email), null);
    assert.equal(await findCredential("' OR '1'='1"), null);
    assert.equal((await authenticate(`${username}@aui.ma`, fixturePassword))?.role, "STUDENT");
    assert.equal(await authenticate(`${username}@aui.ma`, "incorrect"), null);
    const variables: Record<string, string | undefined> = process.env;
    const environment = variables.NODE_ENV;
    const demoSettings = Object.fromEntries(["SCHOLA_DEMO_LOGIN", "SCHOLA_DEMO_ACCOUNTS", "SCHOLA_DEMO_PASSWORD"]
      .map((key) => [key, process.env[key]]));
    const demoPassword = randomBytes(24).toString("base64url");
    try {
      Object.assign(process.env, { SCHOLA_DEMO_LOGIN: "1", SCHOLA_DEMO_ACCOUNTS: username, SCHOLA_DEMO_PASSWORD: demoPassword });
      variables.NODE_ENV = "development";
      assert.equal((await authenticate(`${username.toUpperCase()}@AUI.MA`, demoPassword))?.id, String(profileId));
      assert.equal(await authenticate(`${username}@aui.ma`, username), null);
      assert.equal(await authenticate(username, demoPassword), null);
      variables.NODE_ENV = "production";
      assert.equal(await authenticate(`${username}@aui.ma`, demoPassword), null);
    } finally {
      if (environment === undefined) delete variables.NODE_ENV;
      else variables.NODE_ENV = environment;
      for (const [key, value] of Object.entries(demoSettings)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
    await query("UPDATE login SET is_active=0 WHERE login_id=$1", [profileId]);
    assert.equal(await authenticate(`${username}@aui.ma`, fixturePassword), null);
    await query("INSERT INTO teacher (per_id,department,hire_date) VALUES ($1,'Testing','2020-01-01')", [profileId]);
    assert.equal(await findProfile(profileId), null);
  });
});

test("lms teaching, learning, hinting and four-level snapshots work in a rolled-back offering", async () => {
  const { rows: [count] } = await query<{ tables: number }>(
    "SELECT count(*)::int AS tables FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
  );
  assert.equal(count.tables, 34);

  await rollbackFixture(async () => {
    const { rows: [owner, outsider] } = await query<{ per_id: number }>(
      "SELECT t.per_id FROM teacher t JOIN person p USING(per_id) JOIN login l USING(login_id) WHERE l.is_active=1 ORDER BY t.per_id LIMIT 2",
    );
    const { rows: [learner, assistant] } = await query<{ per_id: number; student_number: string }>(
      "SELECT s.per_id,s.student_number FROM student s JOIN person p USING(per_id) JOIN login l USING(login_id) WHERE l.is_active=1 ORDER BY s.per_id LIMIT 2",
    );
    const teacher = owner.per_id;
    const student = learner.per_id;
    const code = "IT" + randomBytes(4).toString("hex").toUpperCase();
    assert.equal((await findProfile(teacher))?.role, "INSTRUCTOR");

    const offering = { code, catalogTitle: "Integration fixture", catalogDescription: "Testing course relationships", credits: 3, semester: "Fall", year: 2026, section: "01", capacity: 40 };
    const course = await createOffering(teacher, form(offering));
    const anotherCourse = await createOffering(teacher, form({ ...offering, catalogTitle: "", section: "02" }));
    assert.equal((await listCatalog()).find((item) => item.code === code)?.credits, 3);
    assert.equal((await listCourses(teacher, "teacher")).filter((item) => item.code === code).length, 2);
    await assert.rejects(editOffering(outsider.per_id, course, form({ capacity: 45 })));
    await editOffering(teacher, course, form({ capacity: 42 }));
    assert.equal((await courseDetails(course))?.capacity, 42);

    await manageEnrollment(teacher, course, form({ student: learner.student_number, seat: 1 }));
    await assert.rejects(manageEnrollment(teacher, course, form({ student: assistant.student_number, seat: 1 })), /reserved/);
    await assert.rejects(manageEnrollment(teacher, course, form({ student: assistant.student_number, seat: 43 })));
    const [enrollment] = await listRoster(course);
    await manageEnrollment(teacher, course, form({ enrollment: enrollment.enrollment_id, seat: 2, status: "Enrolled", grade: "88.25" }));
    assert.equal((await findEnrollment(student, course))?.final_grade, "88.25");
    assert.equal(await findEnrollment(assistant.per_id, course), null);
    assert.equal((await taughtStudents(teacher)).find((row) => row.enrollment_id === enrollment.enrollment_id)?.seat_number, 2);
    assert.equal((await listCourses(student, "student")).find((item) => item.course_id === course)?.enrollment_status, "Enrolled");

    await manageAssistant(teacher, course, form({ student: assistant.student_number, job: "Grader", start: "2026-09-01" }));
    await manageAssistant(teacher, course, form({ student: assistant.student_number, job: "Teaching Assistant", start: "2026-09-01", end: "2026-12-01" }));
    assert.equal((await listAssistants(course)).length, 1);
    assert.equal((await listAssistants(course))[0].end_date, "2026-12-01");

    await manageModule(teacher, course, form({ title: "Algorithms" }));
    await manageModule(teacher, anotherCourse, form({ title: "Other offering" }));
    const [{ module_id: module }] = await listModules(course);
    const [{ module_id: foreignModule }] = await listModules(anotherCourse);
    const resource = { title: "Professor's notes", type: "link", content: "https://example.test/course-notes", description: "Sorting and search" };
    await assert.rejects(manageResource(teacher, course, form({ ...resource, moduleId: foreignModule })), /module in this course/);
    await manageResource(teacher, course, form(resource));
    const [unassigned] = await listResources(course);
    assert.equal(unassigned.module_id, null);
    await manageResource(teacher, course, form({ ...resource, resourceId: unassigned.resource_id, moduleId: module }));
    assert.equal((await findResource(unassigned.resource_id, student))?.module_id, module);
    await manageResource(teacher, course, form({ ...resource, resourceId: unassigned.resource_id }));
    assert.equal((await findResource(unassigned.resource_id, student))?.module_id, null);
    await manageResource(teacher, course, form({ ...resource, resourceId: unassigned.resource_id, moduleId: module }));
    assert.equal(await findResource(unassigned.resource_id, assistant.per_id), null);
    await assert.rejects(manageResource(teacher, course, form({ ...resource, content: "javascript:alert(1)" })), /https resource URL/);
    await assert.rejects(manageResource(teacher, course, form({ ...resource, content: "https://user:secret@example.test" })), /https resource URL/);
    const upload = form({ ...resource, type: "document" });
    upload.set("content", new File(["sample"], "../fixture.pdf"));
    await assert.rejects(manageResource(teacher, course, upload), /as text/);

    // Change only the fixture; demonstrate the schema's cascade and rollback.
    await assert.rejects(transaction(async (client) => {
      await client.query("DELETE FROM resource WHERE resource_id=$1", [unassigned.resource_id]);
      const placements = await client.query("SELECT 1 FROM module_resource WHERE resource_id=$1", [unassigned.resource_id]);
      assert.equal(placements.rowCount, 0);
      throw new Error("rollback cascade fixture");
    }), /rollback cascade fixture/);
    assert.equal((await findResource(unassigned.resource_id, student))?.module_id, module);
    await assert.rejects(transaction((client) => client.query("UPDATE module SET title=NULL WHERE module_id=$1", [module])), { code: "23502" });
    await assert.rejects(transaction((client) => client.query("UPDATE course SET capacity=46 WHERE course_id=$1", [course])), { code: "23514" });
    await assert.rejects(transaction((client) => client.query("UPDATE course SET code=$2 WHERE course_id=$1", [course, "NOQA_CATALOG"])), { code: "23503" });
    assert.ok((await searchSchola(student, "STUDENT", "Professor's")).some((item) => item.item_id === unassigned.resource_id));

    const mcq = await manageQuestion(teacher, null, form({
      kind: "MCQ", prompt: "Select two stable sorting algorithms.", difficulty: "Medium", points: 2, multiple: 1,
      option: ["Merge sort", "Insertion sort", "Selection sort"], correct: [0, 1],
    }));
    const short = await manageQuestion(teacher, null, form({
      kind: "Short answer", prompt: "Name the search strategy.", difficulty: "Easy", points: 3, model: "Binary search", accepted: "Bisection\nHalving search",
    }));
    const essay = await manageQuestion(teacher, null, form({
      kind: "Essay", prompt: "Explain why sorting helps searching.", difficulty: "Hard", points: 5, min: 3, max: 30, rubric: "Connect order to search.",
    }));
    await manageQuestion(teacher, short, form({
      kind: "Short answer", prompt: "Name the search strategy.", difficulty: "Easy", points: 3, model: "Binary search", accepted: "Bisection\nHalving search\nDichotomic search",
    }));
    assert.equal((await questionBank(teacher, "search")).length >= 2, true);
    assert.deepEqual((await teacherQuestion(teacher, short))?.accepted, ["Bisection", "Halving search", "Dichotomic search"]);
    assert.equal((await teacherQuestion(teacher, essay))?.grading_rubric, "Connect order to search.");

    const input = { title: "Algorithms quiz", description: "Practice search", due: "2099-01-01T00:00", max: 10, type: "Quiz", status: "Draft", module };
    await assert.rejects(manageAssignment(teacher, course, null, form({ ...input, module: foreignModule })));
    const assignment = await manageAssignment(teacher, course, null, form(input));
    assert.equal(await studentAssignment(student, assignment), null);
    for (const question of [short, mcq, essay]) await changeComposition(teacher, assignment, form({ command: "add", question }));
    await changeComposition(teacher, assignment, form({ command: "up", question: mcq }));
    await assert.rejects(changeComposition(teacher, assignment, form({ command: "add", question: mcq })), /already/);
    await assert.rejects(transaction((client) => client.query(
      "INSERT INTO assignment_question (assign_id,question_id,position) VALUES ($1,$2,32767)", [assignment, mcq])),
    { code: "23505", constraint: "assignment_question_pkey" });
    await assert.rejects(manageAssignment(teacher, course, assignment, form({ ...input, status: "Published", max: 9 })), /add up/);
    await manageAssignment(teacher, course, assignment, form({ ...input, status: "Published" }));
    assert.deepEqual((await assignmentQuestions(assignment)).map((item) => item.question_id), [mcq, short, essay]);
    assert.deepEqual((await assignmentOutline(assignment)).map((item) => item.question_id), [mcq, short, essay]);
    assert.deepEqual((await assignmentQuestions(assignment, essay)).map((item) => item.question_id), [essay]);
    assert.equal((await teacherAssignment(teacher, assignment))?.module_id, module);
    assert.equal(await teacherAssignment(outsider.per_id, assignment), null);
    assert.equal((await teacherAssignments(teacher, course)).length, 1);
    assert.equal((await studentAssignments(student, course)).length, 1);

    const second = await manageAssignment(teacher, anotherCourse, null, form({ ...input, module: foreignModule }));
    await manageAssignment(teacher, anotherCourse, second, form({ ...input, module: "" }));
    assert.equal((await teacherAssignment(teacher, second))?.module_id, null);
    await changeComposition(teacher, second, form({ command: "add", question: mcq }));
    assert.equal((await assignmentQuestions(second))[0].question_id, mcq);

    const makeHint = async (level: number) => {
      const session = await startAuthoring(teacher, mcq);
      await addAuthoringReply(teacher, session, form({ last: 1, reply: "Think about equal keys and whether order is preserved." }));
      await draftHint(teacher, session, form({ last: 3 }));
      assert.deepEqual((await conversation(session)).map((turn) => turn.turn_number), [1, 2, 3, 4]);
      await publishHint(teacher, session, form({ level, content: `Think of two items that compare equal. Hint level ${level}.` }));
    };
    await makeHint(1);
    await makeHint(2);
    const [firstHint] = await listHints(mcq);
    assert.equal(firstHint.source, "Instructor with local scaffold");
    await rateHint(teacher, firstHint.hint_id, form({ rating: 2, comment: "Give a clearer first step." }));
    assert.equal((await feedback(teacher, mcq))[0].rating, 2);
    assert.equal((await sessions(teacher, mcq)).length, 2);
    assert.ok((await sessions(teacher, mcq)).every((item) => item.status === "Completed" && item.hint_id !== null));

    const options = (await teacherQuestion(teacher, mcq))!.options;
    const studentView = (await assignmentQuestions(assignment))[0];
    assert.equal("correct" in studentView.options[0], false);
    assert.equal("accepted" in studentView, false);
    assert.equal((await hintLevelsForAssignment(assignment, null))[0].content, null);
    await assert.rejects(requestHint(student, assignment, mcq, 2), /next available/);
    await requestHint(student, assignment, mcq, 1);
    const submission = (await studentAssignment(student, assignment))!.submission_id!;
    assert.ok((await availableHints(mcq, submission))[0].content);
    await assert.rejects(saveAttempt(assistant.per_id, assignment, mcq, form({ option: options[0].option_id })));
    await assert.rejects(saveAttempt(student, assignment, mcq, form({ option: 2147483647 })));
    await assert.rejects(handIn(student, assignment), /every question/);
    const wrong = await saveAttempt(student, assignment, mcq, form({ option: options[2].option_id, seconds: 24 }));
    const draftProgress = (await studentProgress(student)).find((row) => row.module_id === module);
    assert.equal(draftProgress?.attempts, 1);
    assert.equal(draftProgress.checked, 0);
    assert.equal(draftProgress.average, null);
    await requestHint(student, assignment, mcq, 2);
    await requestHint(student, assignment, mcq, 2);
    await assert.rejects(saveAttempt(student, assignment, mcq, form({ option: options[0].option_id })), /already saved/);
    const right = await saveAttempt(student, assignment, mcq, form({ option: options.slice(0, 2).map((item) => item.option_id), previous: 1, seconds: 10 }));
    await assert.rejects(transaction((client) => client.query(
      "UPDATE attempt SET attempt_number=1 WHERE attempt_id=$1", [right])),
    { code: "23505", constraint: "uq_attempt_number" });
    const shortAttempt = await saveAttempt(student, assignment, short, form({ answer: "  BISECTION  " }));
    await assert.rejects(saveAttempt(student, assignment, essay, form({ answer: "Short" })), /word limits/);
    const essayAttempt = await saveAttempt(student, assignment, essay, form({ answer: "Sorting supports comparing each candidate key." }));
    await handIn(student, assignment);
    assert.equal((await teacherSubmissions(teacher, assignment))[0].status, "Submitted");
    assert.equal(await pendingReview(teacher).then((items) => items.find((item) => item.assign_id === assignment)?.pending), 1);
    assert.equal((await attemptsFor(submission, assignment)).find((attempt) => attempt.attempt_id === right)?.selections.length, 2);
    await assert.rejects(releaseGrade(outsider.per_id, submission, assignment, form({})));
    await assert.rejects(releaseGrade(teacher, submission, assignment, form({ [`score-${right}`]: 2 })), /each handed-in answer/);
    assert.equal((await attemptsFor(submission, assignment)).find((sample) => sample.attempt_id === right)?.final_score, null);
    await assert.rejects(transaction((client) => client.query(
      "UPDATE submission SET status='Graded' WHERE submission_id=$1", [submission])), { code: "23514" });
    await releaseGrade(teacher, submission, assignment, form({
      [`score-${right}`]: 2, [`score-${shortAttempt}`]: 3, [`score-${essayAttempt}`]: 4.5,
    }));
    await saveAttempt(student, assignment, mcq, form({ option: options[2].option_id, previous: 2 }));
    assert.equal((await studentAssignment(student, assignment))?.final_score, "9.50");
    assert.equal((await studentAttemptHistory(student)).find((entry) => entry.attempt_id === right)?.question_id, mcq);
    assert.ok((await studentProgress(student)).some((row) => row.module_id === module && row.attempts === 5 && row.retries === 2));

    assert.equal((await learnerSnapshots(student, course, "course")).length, 0);
    const { rows: additional } = await query<{ student_number: string }>(
      `SELECT student_number FROM student JOIN person USING(per_id) JOIN login USING(login_id) WHERE is_active=1 AND per_id NOT IN ($1,$2) ORDER BY per_id LIMIT 4`, [student, assistant.per_id],
    );
    for (const [index, candidate] of additional.entries()) {
      await manageEnrollment(teacher, course, form({ student: candidate.student_number, seat: index + 3 }));
    }
    const at = await generateCourseSnapshots(teacher, course);
    for (const [level, target] of [["course", course], ["assignment", assignment], ["module", module], ["question", mcq]] as const) {
      const saved = (await snapshots(teacher, course, level)).find((item) => item.id === target);
      assert.equal(saved?.generated_at, at);
      assert.equal(saved.number_of_attempts, level === "question" ? 3 : 5);
      assert.ok(saved.success_rate !== null);
      const learnerView = (await learnerSnapshots(student, course, level)).find((item) => item.id === target);
      assert.equal(learnerView?.generated_at, at);
      assert.equal((await learnerSnapshots(assistant.per_id, course, level)).length, 0);
      assert.equal((await snapshots(outsider.per_id, course, level)).length, 0);
      if (level === "question") assert.equal(saved.average_score, "33.33");
      else assert.equal(saved.average_score, "58.00");
    }
    const totals = (await hintUsage(teacher, course)).find((row) => row.question_id === mcq);
    assert.equal(totals?.requests, 2);
    assert.equal(totals.linked_attempts, 1);
    assert.equal(totals.improved, 1);
    assert.equal(totals.low_ratings, 1);
    const details = await hintUsageDetail(teacher, course, mcq);
    assert.ok(details.some((row) => row.before_id === wrong && row.after_id === right));
    assert.ok(details.some((row) => row.before_id === null));

    const totalAttempts = attemptPageSize + 2;
    for (let previous = 3; previous < totalAttempts; previous++) {
      await saveAttempt(student, assignment, mcq, form({ option: options[2].option_id, previous }));
    }
    const firstPage = await questionAttemptPage(submission, assignment, mcq, 0);
    assert.equal(firstPage.length, attemptPageSize + 1);
    assert.deepEqual(firstPage.slice(0, attemptPageSize).map((attempt) => attempt.attempt_number),
      Array.from({ length: attemptPageSize }, (_, offset) => totalAttempts - offset));
    const secondPage = await questionAttemptPage(submission, assignment, mcq, 1);
    assert.deepEqual(secondPage.map((attempt) => attempt.attempt_number), [2, 1]);
    assert.equal(secondPage[0].selections.length, 2);
    assert.equal((await questionAttemptPage(submission, second, mcq, 0)).length, 0);
    assert.deepEqual((await completedQuestions(submission, assignment)).find((item) => item.question_id === mcq),
      { question_id: mcq, attempt_number: totalAttempts });
  });
});

test("PostgreSQL connection failures return promptly and the configured pool remains usable", async () => {
  const socket = createServer();
  await new Promise<void>((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const address = socket.address();
  assert.ok(typeof address === "object" && address !== null);
  const port = address.port;
  await new Promise<void>((resolve, reject) => socket.close((error) => error ? reject(error) : resolve()));
  const unreachable = new Pool({ host: "127.0.0.1", port, connectionTimeoutMillis: 1000 });
  try {
    await assert.rejects(() => unreachable.query("SELECT 1"), { code: "ECONNREFUSED" });
  } finally {
    await unreachable.end();
  }
  const { rows: [result] } = await query<{ database: string }>("SELECT current_database() AS database");
  assert.equal(result.database, "lms");
});
