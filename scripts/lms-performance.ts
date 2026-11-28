import assert from "node:assert/strict";
import { pool, query } from "@/lib/db";
import { hintUsage, learnerSnapshots, snapshots } from "@/server/repositories/analytics";
import { studentAssignments, teacherAssignments } from "@/server/repositories/assignments";
import { listCourses, listRoster } from "@/server/repositories/courses";
import { questionBank } from "@/server/repositories/questions";
import { attemptsFor, pendingReview, studentAttemptHistory, studentProgress, teacherSubmissions, handInAttempts } from "@/server/repositories/submissions";

async function main() {
  const { rows: [row] } = await query<{
    teacher_id: number; student_id: number; course_id: number; assign_id: number; submission_id: number;
  }>(`SELECT c.teacher_id,e.student_id,c.course_id,s.assign_id,s.submission_id
    FROM course c JOIN enrollment e USING(course_id) JOIN submission s USING(enrollment_id)
    JOIN assignment a ON a.assign_id=s.assign_id AND a.course_id=c.course_id
    WHERE e.status='Enrolled' AND s.submitted_at IS NOT NULL
    ORDER BY s.submission_id LIMIT 1`);
  assert.ok(row, "Expected the populated lms dataset");
  const { rows: [data] } = await query<{ database: string; attempts: number; selections: number; submissions: number; hints: number }>(
    `SELECT current_database() AS database,(SELECT count(*)::int FROM attempt) AS attempts,
        (SELECT count(*)::int FROM attempt_selected_option) AS selections,
        (SELECT count(*)::int FROM submission) AS submissions,(SELECT count(*)::int FROM hint_request) AS hints`,
  );
  assert.equal(data.database, "lms");
  const { teacher_id: teacher, student_id: student, course_id: course, assign_id: assignment, submission_id: submission } = row;
  const levels = ["course", "assignment", "module", "question"] as const;
  const cases = {
    "Student dashboard reads": () => Promise.all([listCourses(student, "student"), studentAssignments(student)]),
    "Instructor dashboard reads": () => Promise.all([listCourses(teacher, "teacher"), pendingReview(teacher)]),
    "Course roster": () => listRoster(course),
    "Instructor assignment list": () => teacherAssignments(teacher),
    "Paginated question bank": () => questionBank(teacher),
    "Student progress and history": () => Promise.all([studentProgress(student), studentAttemptHistory(student)]),
    "Grading reads": () => Promise.all([
      teacherSubmissions(teacher, assignment), attemptsFor(submission, assignment), handInAttempts(submission, assignment, "9999-12-31 23:59:59.999999"),
    ]),
    "Instructor hint analytics": () => hintUsage(teacher, course),
    "Four instructor snapshots": () => Promise.all(levels.map((level) => snapshots(teacher, course, level))),
    "Four student snapshots": () => Promise.all(levels.map((level) => learnerSnapshots(student, course, level))),
  };

  console.log(`Populated lms: ${data.submissions} submissions, ${data.attempts} attempts, ${data.selections} selections, ${data.hints} hint requests`);
  const results = [];
  for (const [scenario, read] of Object.entries(cases)) {
    await read();
    const samples = [];
    for (let run = 0; run < 20; run++) {
      const start = performance.now();
      await read();
      samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    results.push({ scenario, median_ms: samples[9].toFixed(2), p95_ms: samples[18].toFixed(2) });
  }
  await Promise.all(Array.from({ length: 20 }, () => cases["Instructor dashboard reads"]()));
  assert.equal(pool.waitingCount, 0);
  assert.equal(pool.idleCount, pool.totalCount);
  console.table(results);
}

main().finally(() => pool.end());
