import type { PoolClient } from "pg";
import { query } from "@/lib/db";
import { nextId } from "./ids";

export type Assignment = {
  assign_id: number;
  course_id: number;
  code: string;
  course_title: string;
  section: string;
  title: string;
  description: string | null;
  due_at: string;
  maximum_score: string;
  type: string;
  status: string;
  module_id: number | null;
  module_title: string | null;
  is_archived: number;
  question_count: number;
};
export type TeacherAssignment = Assignment & { submission_count: number };
export type StudentAssignment = Assignment & {
  enrollment_id: number;
  submission_id: number | null;
  submitted_at: string | null;
  submission_status: string | null;
  final_score: string | null;
  ai_score: string | null;
};

const details = `
  SELECT a.assign_id,a.course_id,a.title,a.description,a.due_at,a.maximum_score,a.type,a.status,c.code, cc.title AS course_title, c.section, c.is_archived,
    m.module_id, m.title AS module_title,
    (SELECT count(*)::int FROM assignment_question aq WHERE aq.assign_id=a.assign_id) AS question_count`;
const submissionCount = `,
    (SELECT count(*)::int FROM submission s JOIN enrollment e USING (enrollment_id)
     WHERE s.assign_id=a.assign_id AND e.course_id=a.course_id AND s.submitted_at IS NOT NULL) AS submission_count`;
const joins = `
  FROM assignment a JOIN course c USING (course_id) JOIN course_catalog cc USING (code)
  LEFT JOIN module_assignment ma USING (assign_id)
  LEFT JOIN module m ON m.module_id = ma.module_id AND m.course_id = a.course_id`;
const studentFields = `
  , e.enrollment_id, s.submission_id, s.submitted_at, s.status AS submission_status, s.final_score, CASE WHEN s.status='Graded' THEN s.ai_score END AS ai_score`;
const studentJoins = `
  JOIN enrollment e ON e.course_id=a.course_id AND e.student_id=$1
  LEFT JOIN submission s ON s.enrollment_id=e.enrollment_id AND s.assign_id=a.assign_id`;

export async function teacherAssignments(teacher: number, courseId: number | null = null) {
  return (await query<TeacherAssignment>(
    `${details} ${submissionCount} ${joins} WHERE c.teacher_id=$1 AND ($2::int IS NULL OR a.course_id=$2)
     ORDER BY a.due_at DESC, a.assign_id`, [teacher, courseId],
  )).rows;
}

export async function teacherAssignment(teacher: number, assignment: number, client?: PoolClient) {
  const sql = `${details} ${submissionCount} ${joins} WHERE c.teacher_id=$1 AND a.assign_id=$2`;
  const result = client ? await client.query<TeacherAssignment>(sql, [teacher, assignment]) : await query<TeacherAssignment>(sql, [teacher, assignment]);
  return result.rows[0] ?? null;
}

export async function studentAssignments(student: number, courseId: number | null = null) {
  return (await query<StudentAssignment>(
    `${details} ${studentFields} ${joins} ${studentJoins}
     WHERE e.status='Enrolled' AND a.status IN ('Published','Closed') AND ($2::int IS NULL OR a.course_id=$2)
     ORDER BY a.due_at DESC, a.assign_id`, [student, courseId],
  )).rows;
}

export async function studentAssignment(student: number, assignment: number, client?: PoolClient) {
  const sql = `${details} ${studentFields} ${joins} ${studentJoins}
    WHERE e.status='Enrolled' AND a.status IN ('Published','Closed') AND a.assign_id=$2`;
  const result = client ? await client.query<StudentAssignment>(sql, [student, assignment]) : await query<StudentAssignment>(sql, [student, assignment]);
  return result.rows[0] ?? null;
}

type AssignmentInput = {
  title: string; description: string | null; type: string; status: string; due: string; max: number; module: number | null;
};

export async function saveAssignment(
  client: PoolClient, course: number, assignmentId: number | null, data: AssignmentInput,
) {
  const id = assignmentId ?? await nextId(client, "assignment");
  const values = [id, course, data.title, data.description, data.type, data.status, data.due, data.max];
  if (assignmentId === null) {
    await client.query(
      `INSERT INTO assignment (assign_id,course_id,title,description,type,status,due_at,maximum_score)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, values,
    );
  } else {
    await client.query(
      `UPDATE assignment SET title=$3, description=$4, type=$5, status=$6, due_at=$7, maximum_score=$8
       WHERE assign_id=$1 AND course_id=$2`, values,
    );
  }
  if (data.module === null) {
    await client.query("DELETE FROM module_assignment WHERE assign_id=$1", [id]);
  } else {
    await client.query(
      `INSERT INTO module_assignment (assign_id,module_id) VALUES ($1,$2)
       ON CONFLICT (assign_id) DO UPDATE SET module_id=excluded.module_id`, [id, data.module],
    );
  }
  return id;
}

export async function composition(client: PoolClient, assignment: number) {
  return (await client.query<{ question_id: number; position: number; points: string }>(
    `SELECT aq.question_id, aq.position, q.points FROM assignment_question aq JOIN question q USING (question_id)
     WHERE aq.assign_id=$1 ORDER BY aq.position`, [assignment],
  )).rows;
}

export async function replaceComposition(client: PoolClient, assignment: number, ids: number[]) {
  await client.query("DELETE FROM assignment_question WHERE assign_id=$1", [assignment]);
  await client.query(
    `INSERT INTO assignment_question (assign_id,question_id,position)
     SELECT $1, item.question_id, item.position::smallint FROM unnest($2::int[]) WITH ORDINALITY item(question_id,position)`,
    [assignment, ids],
  );
}

export async function hasWork(client: PoolClient, assignment: number) {
  return Boolean((await client.query("SELECT 1 FROM submission WHERE assign_id=$1 LIMIT 1", [assignment])).rowCount);
}
