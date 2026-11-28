import type { PoolClient } from "pg";
import { query } from "@/lib/db";
import { nextId } from "./ids";

export type Attempt = {
  attempt_id: number;
  question_id: number;
  attempt_number: number;
  answer_text: string | null;
  is_correct: number | null;
  ai_score: string | null;
  final_score: string | null;
  points: string;
  time_spent: number | null;
  attempted_at: string;
  selections: { label: string; text: string }[];
};
export type HandIn = {
  submission_id: number;
  assign_id: number;
  student_id: number;
  name: string;
  submitted_at: string;
  status: string;
  ai_score: string | null;
  final_score: string | null;
};

export async function teacherSubmissions(teacher: number, assignment: number) {
  return (await query<HandIn>(
    `SELECT s.submission_id,s.assign_id,e.student_id,concat_ws(' ',p.per_fname,p.per_lname) AS name,
       s.submitted_at,s.status,s.ai_score,s.final_score
     FROM submission s JOIN assignment a USING (assign_id) JOIN course c USING (course_id)
     JOIN enrollment e ON e.enrollment_id=s.enrollment_id AND e.course_id=a.course_id
     JOIN student st ON st.per_id=e.student_id JOIN person p ON p.per_id=st.per_id
     WHERE c.teacher_id=$1 AND a.assign_id=$2 AND s.submitted_at IS NOT NULL
     ORDER BY s.status='Graded', s.submitted_at DESC, s.submission_id`, [teacher, assignment],
  )).rows;
}

const attemptRows = `
    SELECT t.attempt_id,t.question_id,t.attempt_number,t.answer_text,t.is_correct,t.ai_score,t.final_score,t.time_spent,t.attempted_at,q.points,
      coalesce((SELECT jsonb_agg(jsonb_build_object('label',o.option_label,'text',o.option_text)
       ORDER BY o.option_label)
       FROM attempt_selected_option so JOIN question_option o USING (option_id)
       WHERE so.attempt_id=t.attempt_id AND o.question_id=t.question_id),'[]') AS selections
    FROM attempt t
    JOIN submission s ON s.submission_id=t.submission_id AND s.assign_id=$2
    JOIN assignment a ON a.assign_id=s.assign_id
    JOIN enrollment e ON e.enrollment_id=s.enrollment_id AND e.course_id=a.course_id
    JOIN assignment_question aq ON aq.question_id=t.question_id AND aq.assign_id=s.assign_id
    JOIN question q ON q.question_id=t.question_id WHERE t.submission_id=$1`;

export async function attemptsFor(submission: number, assignment: number, client?: PoolClient) {
  const sql = `${attemptRows} ORDER BY aq.position,t.attempt_number DESC`;
  return (client ? await client.query<Attempt>(sql, [submission, assignment]) : await query<Attempt>(sql, [submission, assignment])).rows;
}

export const attemptPageSize = 8;

export async function questionAttemptPage(submission: number, assignment: number, question: number, page: number) {
  return (await query<Attempt>(
    `${attemptRows} AND t.question_id=$3 ORDER BY t.attempt_number DESC LIMIT $4 OFFSET $5`,
    [submission, assignment, question, attemptPageSize + 1, page * attemptPageSize],
  )).rows;
}

export async function completedQuestions(submission: number, assignment: number) {
  return (await query<{ question_id: number; attempt_number: number }>(
    `SELECT t.question_id,max(t.attempt_number)::int AS attempt_number FROM submission s
     JOIN attempt t USING(submission_id)
     JOIN assignment_question aq ON aq.assign_id=s.assign_id AND aq.question_id=t.question_id
     WHERE s.submission_id=$1 AND s.assign_id=$2 GROUP BY t.question_id`, [submission, assignment],
  )).rows;
}

export async function handInAttempts(submission: number, assignment: number, submittedAt: string, client?: PoolClient) {
  const sql = `SELECT DISTINCT ON (aq.position) t.attempt_id,t.question_id,t.attempt_number,t.ai_score,t.final_score,q.points
    FROM submission s JOIN assignment a USING(assign_id)
    JOIN enrollment e ON e.enrollment_id=s.enrollment_id AND e.course_id=a.course_id
    JOIN attempt t USING(submission_id)
    JOIN assignment_question aq ON aq.assign_id=s.assign_id AND aq.question_id=t.question_id
    JOIN question q ON q.question_id=t.question_id
    WHERE s.submission_id=$1 AND s.assign_id=$2 AND t.attempted_at<=$3
    ORDER BY aq.position,t.attempt_number DESC`;
  type Scored = Pick<Attempt, "attempt_id" | "question_id" | "attempt_number" | "ai_score" | "final_score" | "points">;
  return (client ? await client.query<Scored>(sql, [submission, assignment, submittedAt])
    : await query<Scored>(sql, [submission, assignment, submittedAt])).rows;
}

export async function pendingReview(teacher: number) {
  const { rows } = await query<{ assign_id: number; code: string; title: string; pending: number }>(
    `SELECT a.assign_id,c.code,a.title,count(*)::int AS pending
     FROM submission s JOIN assignment a USING(assign_id) JOIN course c USING(course_id)
     JOIN enrollment e ON e.enrollment_id=s.enrollment_id AND e.course_id=a.course_id
     WHERE c.teacher_id=$1 AND s.status='Submitted' AND s.submitted_at IS NOT NULL
     GROUP BY a.assign_id,c.code ORDER BY pending DESC,a.due_at DESC`, [teacher],
  );
  return rows;
}

export async function ensureSubmission(client: PoolClient, enrollment: number, assignment: number, known: number | null) {
  if (known !== null) return known;
  const id = await nextId(client, "submission");
  await client.query(
    "INSERT INTO submission (submission_id,enrollment_id,assign_id,status) VALUES ($1,$2,$3,'Submitted')",
    [id, enrollment, assignment],
  );
  return id;
}

export async function lastAttempt(client: PoolClient | null, submission: number, question: number) {
  const sql = `SELECT attempt_id,attempt_number,attempted_at FROM attempt WHERE submission_id=$1 AND question_id=$2
     ORDER BY attempt_number DESC LIMIT 1`;
  type LastAttempt = { attempt_id: number; attempt_number: number; attempted_at: string };
  const { rows } = client ? await client.query<LastAttempt>(sql, [submission, question])
    : await query<LastAttempt>(sql, [submission, question]);
  return rows[0] ?? null;
}

export async function insertAttempt(
  client: PoolClient, input: {
    submission: number; question: number; number: number; answer: string | null;
    correct: number | null; score: number | null; seconds: number | null; at: string; options: number[];
  },
) {
  const id = await nextId(client, "attempt");
  await client.query(
    `INSERT INTO attempt (attempt_id,submission_id,question_id,attempt_number,answer_text,is_correct,ai_score,time_spent,attempted_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [id,input.submission,input.question,input.number,input.answer,input.correct,input.score,input.seconds,input.at],
  );
  if (input.options.length) {
    await client.query(
      "INSERT INTO attempt_selected_option (attempt_id,option_id) SELECT $1,unnest($2::int[])",
      [id, input.options],
    );
  }
  return id;
}

export async function markSubmitted(client: PoolClient, id: number, at: string, score: number | null) {
  await client.query(
    "UPDATE submission SET submitted_at=$2,ai_score=$3 WHERE submission_id=$1 AND submitted_at IS NULL",
    [id, at, score],
  );
}

export async function submissionToGrade(client: PoolClient, teacher: number, submission: number) {
  const { rows } = await client.query<{ assign_id: number; submitted_at: string; maximum_score: string }>(
    `SELECT a.assign_id,s.submitted_at,a.maximum_score
     FROM submission s JOIN assignment a USING (assign_id) JOIN course c USING (course_id)
     JOIN enrollment e ON e.enrollment_id=s.enrollment_id AND e.course_id=a.course_id
     WHERE s.submission_id=$1 AND c.teacher_id=$2 AND s.submitted_at IS NOT NULL FOR UPDATE OF s`,
    [submission, teacher],
  );
  return rows[0] ?? null;
}

export async function gradeAttempt(client: PoolClient, attempt: number, score: number) {
  await client.query("UPDATE attempt SET final_score=$2 WHERE attempt_id=$1", [attempt, score]);
}

export async function gradeSubmission(client: PoolClient, submission: number, score: number) {
  await client.query("UPDATE submission SET final_score=$2,status='Graded' WHERE submission_id=$1", [submission, score]);
}

export async function studentProgress(student: number) {
  return (await query<{
    course_id: number; code: string; module_id: number | null; module_title: string | null;
    attempts: number; correct: number; checked: number; seconds: number; average: string | null; retries: number;
  }>(
    `SELECT a.course_id,c.code,m.module_id,m.title AS module_title,count(*)::int AS attempts,
       count(*) FILTER (WHERE s.submitted_at IS NOT NULL AND t.is_correct=1)::int AS correct,
       count(t.is_correct) FILTER (WHERE s.submitted_at IS NOT NULL)::int AS checked,
       coalesce(sum(t.time_spent),0)::float8 AS seconds,
       round(avg(100 * coalesce(t.final_score,t.ai_score) / nullif(q.points,0))
         FILTER (WHERE s.submitted_at IS NOT NULL),2) AS average,
       count(*) FILTER (WHERE t.attempt_number>1)::int AS retries
     FROM enrollment e JOIN submission s USING (enrollment_id)
     JOIN assignment a ON a.assign_id=s.assign_id AND a.course_id=e.course_id JOIN course c ON c.course_id=a.course_id
     JOIN attempt t USING (submission_id)
     JOIN assignment_question aq ON aq.assign_id=a.assign_id AND aq.question_id=t.question_id
     JOIN question q ON q.question_id=t.question_id
     LEFT JOIN module_assignment ma ON ma.assign_id=a.assign_id
     LEFT JOIN module m ON m.module_id=ma.module_id AND m.course_id=a.course_id
     WHERE e.student_id=$1 AND e.status='Enrolled' AND a.status IN ('Published','Closed')
     GROUP BY a.course_id,c.code,m.module_id,m.title ORDER BY c.code,average NULLS LAST,m.title`, [student],
  )).rows;
}

export async function studentAttemptHistory(student: number) {
  return (await query<{
    attempt_id: number; attempted_at: string; attempt_number: number; assign_id: number; question_id: number;
    title: string; question_text: string;
  }>(
    `SELECT t.attempt_id,t.attempted_at,t.attempt_number,a.assign_id,t.question_id,a.title,q.question_text
     FROM enrollment e JOIN submission s USING (enrollment_id) JOIN attempt t USING (submission_id)
     JOIN assignment a ON a.assign_id=s.assign_id AND a.course_id=e.course_id
     JOIN assignment_question aq ON aq.assign_id=s.assign_id AND aq.question_id=t.question_id
     JOIN question q ON q.question_id=t.question_id
     WHERE e.student_id=$1 AND e.status='Enrolled' AND a.status IN ('Published','Closed')
     ORDER BY t.attempted_at DESC,t.attempt_id DESC LIMIT 30`, [student],
  )).rows;
}
