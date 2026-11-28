import type { PoolClient } from "pg";
import { query } from "@/lib/db";
import { nextId } from "./ids";

export type Snapshot = {
  id: number;
  label: string;
  average_score: string | null;
  success_rate: string | null;
  number_of_attempts: number | null;
  generated_at: string | null;
};
export type SnapshotLevel = "course" | "assignment" | "module" | "question";

const levels = {
  course: {
    table: "course_statistics", pk: "course_stat_id", key: "course_id",
    targets: "SELECT c.course_id AS id,cc.title AS label FROM course c JOIN course_catalog cc USING(code) WHERE c.course_id=$1 AND c.teacher_id=$2",
    group: "t.course_id", filter: "t.course_id=$1",
  },
  assignment: {
    table: "assignment_statistics", pk: "assign_stat_id", key: "assign_id",
    targets: "SELECT a.assign_id AS id,a.title AS label FROM assignment a JOIN course c USING(course_id) WHERE a.course_id=$1 AND c.teacher_id=$2",
    group: "t.assign_id", filter: "t.course_id=$1",
  },
  module: {
    table: "module_statistics", pk: "module_stat_id", key: "module_id",
    targets: "SELECT m.module_id AS id,m.title AS label FROM module m JOIN course c USING(course_id) WHERE m.course_id=$1 AND c.teacher_id=$2",
    group: "t.module_id", filter: "t.course_id=$1",
  },
  question: {
    table: "question_statistics", pk: "question_stat_id", key: "question_id",
    targets: `SELECT DISTINCT q.question_id AS id,q.question_text AS label
      FROM assignment_question aq JOIN question q USING(question_id) JOIN assignment a USING(assign_id)
      JOIN course c USING(course_id) WHERE a.course_id=$1 AND c.teacher_id=$2 AND q.author_teacher_id=$2`,
    group: "t.question_id", filter: "true",
  },
} as const;

function latestSnapshots(level: SnapshotLevel, targets: string, course: number, person: number) {
  const { table, key } = levels[level];
  return query<Snapshot>(
    `SELECT item.id,item.label,s.average_score,s.success_rate,s.number_of_attempts,s.generated_at
     FROM (${targets}) item
     LEFT JOIN LATERAL (
       SELECT average_score,success_rate,number_of_attempts,generated_at
       FROM ${table} WHERE ${key}=item.id ORDER BY generated_at DESC LIMIT 1
     ) s ON true ORDER BY s.success_rate NULLS LAST,item.id`, [course, person],
  ).then((result) => result.rows);
}

export function snapshots(teacher: number, course: number, level: SnapshotLevel) {
  return latestSnapshots(level, levels[level].targets, course, teacher);
}

const learnerTargets = {
  course: `SELECT c.course_id AS id,cc.title AS label FROM course c JOIN course_catalog cc USING(code) WHERE c.course_id=$1`,
  assignment: `SELECT a.assign_id AS id,a.title AS label FROM assignment a WHERE a.course_id=$1 AND a.status IN ('Published','Closed')`,
  module: `SELECT m.module_id AS id,m.title AS label FROM module m WHERE m.course_id=$1`,
  question: `SELECT DISTINCT q.question_id AS id,q.question_text AS label
    FROM assignment_question aq JOIN assignment a USING(assign_id) JOIN question q USING(question_id)
    WHERE a.course_id=$1 AND a.status IN ('Published','Closed')`,
} as const;

export function learnerSnapshots(student: number, course: number, level: SnapshotLevel) {
  return latestSnapshots(level, `SELECT target.* FROM (${learnerTargets[level]}) target
    WHERE EXISTS (SELECT 1 FROM enrollment WHERE course_id=$1 AND student_id=$2 AND status='Enrolled')
    AND (SELECT count(*) FROM enrollment WHERE course_id=$1 AND status='Enrolled') >= 5`, course, student);
}

export async function snapshotTimestamp(client: PoolClient) {
  return (await client.query<{ timestamp: string }>(
    "SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS.US') AS timestamp",
  )).rows[0].timestamp;
}

export async function saveSnapshots(client: PoolClient, teacher: number, course: number, level: SnapshotLevel, at: string) {
  const schema = levels[level];
  const firstId = await nextId(client, schema.table);
  await client.query(
    `WITH targets AS (${schema.targets}),
      measured AS (
        SELECT a.course_id,a.assign_id,m.module_id,t.question_id,
          CASE WHEN s.submitted_at IS NOT NULL AND q.points > 0 AND coalesce(t.final_score,t.ai_score) IS NOT NULL
            THEN least(100,100 * coalesce(t.final_score,t.ai_score) / q.points) END AS pct,
          CASE WHEN s.submitted_at IS NOT NULL
            THEN coalesce(t.final_score >= q.points * 0.7,t.is_correct=1,t.ai_score >= q.points * 0.7) END AS pass
        FROM attempt t JOIN submission s USING(submission_id)
        JOIN assignment a USING(assign_id) JOIN course c USING(course_id)
        JOIN enrollment e ON e.enrollment_id=s.enrollment_id AND e.course_id=a.course_id
        JOIN assignment_question aq ON aq.assign_id=a.assign_id AND aq.question_id=t.question_id
        JOIN question q ON q.question_id=t.question_id
        LEFT JOIN module_assignment ma ON ma.assign_id=a.assign_id
        LEFT JOIN module m ON m.module_id=ma.module_id AND m.course_id=a.course_id
        WHERE c.teacher_id=$2
      ), totals AS (
        SELECT item.id, count(t.question_id)::int AS attempts, round(avg(t.pct),2) AS average,
          round(100 * avg(t.pass::int),2) AS success
        FROM targets item LEFT JOIN measured t ON ${schema.group}=item.id AND ${schema.filter}
        GROUP BY item.id
      )
      INSERT INTO ${schema.table} (${schema.pk},${schema.key},average_score,success_rate,number_of_attempts,generated_at)
      SELECT ($4::bigint + row_number() OVER (ORDER BY id) - 1)::integer,id,average,success,attempts,$3
      FROM totals ON CONFLICT (${schema.key},generated_at) DO NOTHING`, [course, teacher, at, firstId],
  );
}

export type HintUsage = {
  question_id: number; title: string; requests: number; linked_attempts: number; compared: number;
  improved: number; reviewed_hints: number; average_rating: string | null; low_ratings: number;
};

const courseUsage = `
  FROM hint_request hr JOIN hint h USING(hint_id) JOIN question q USING(question_id)
  JOIN submission s USING(submission_id)
  JOIN assignment a USING(assign_id) JOIN course c USING(course_id)
  JOIN enrollment e ON e.enrollment_id=s.enrollment_id AND e.course_id=a.course_id
  JOIN assignment_question aq ON aq.assign_id=a.assign_id AND aq.question_id=h.question_id
  LEFT JOIN hint_request_attempt hra USING(request_id)
  LEFT JOIN attempt prior ON prior.attempt_id=hra.attempt_id AND prior.submission_id=s.submission_id
                      AND prior.question_id=h.question_id AND prior.attempted_at<=hr.requested_at
  LEFT JOIN LATERAL (
    SELECT t.attempt_id,t.attempt_number,t.is_correct,coalesce(t.final_score,t.ai_score) AS score FROM attempt t
    WHERE t.submission_id=s.submission_id AND t.question_id=h.question_id
      AND t.attempt_number>prior.attempt_number AND t.attempted_at>=hr.requested_at
    ORDER BY t.attempt_number LIMIT 1
  ) later ON true`;

export async function hintUsage(teacher: number, course: number) {
  return (await query<HintUsage>(
    `WITH usage AS (
       SELECT q.question_id,q.question_text AS title,count(*)::int AS requests,
         count(prior.attempt_id)::int AS linked_attempts,
         count(*) FILTER (WHERE coalesce(prior.final_score,prior.ai_score) IS NOT NULL AND later.score IS NOT NULL)::int AS compared,
         count(*) FILTER (WHERE later.score>coalesce(prior.final_score,prior.ai_score))::int AS improved
       ${courseUsage}
       WHERE c.teacher_id=$1 AND c.course_id=$2 GROUP BY q.question_id
      ), ratings AS (
       SELECT h.question_id,count(DISTINCT h.hint_id)::int AS reviewed_hints,round(avg(hf.rating),2) AS average_rating,
         count(*) FILTER (WHERE hf.rating<=2)::int AS low_ratings
       FROM hint_feedback hf JOIN hint h USING(hint_id) JOIN question q USING(question_id)
       WHERE q.author_teacher_id=$1 GROUP BY h.question_id
      )
      SELECT u.*, coalesce(r.reviewed_hints,0) AS reviewed_hints,r.average_rating,coalesce(r.low_ratings,0) AS low_ratings
      FROM usage u LEFT JOIN ratings r USING(question_id)
      ORDER BY u.requests DESC,u.question_id`, [teacher, course],
  )).rows;
}

export async function hintUsageDetail(teacher: number, course: number, question: number) {
  return (await query<{
    request_id: number; title: string; assign_id: number; submission_id: number; hint_level: number;
    requested_at: string; handed_in: boolean; before_id: number | null; before_attempt: number | null; before_score: string | null;
    after_id: number | null; after_attempt: number | null; after_score: string | null;
  }>(
    `SELECT hr.request_id,a.title,a.assign_id,s.submission_id,h.hint_level,hr.requested_at,s.submitted_at IS NOT NULL AS handed_in,
       prior.attempt_id AS before_id,prior.attempt_number AS before_attempt,coalesce(prior.final_score,prior.ai_score) AS before_score,
       later.attempt_id AS after_id,later.attempt_number AS after_attempt,later.score AS after_score
     ${courseUsage}
     WHERE c.teacher_id=$1 AND c.course_id=$2 AND h.question_id=$3
     ORDER BY hr.requested_at DESC,hr.request_id DESC LIMIT 50`, [teacher, course, question],
  )).rows;
}

export async function taughtStudents(teacher: number) {
  return (await query<{ course_id: number; code: string; section: string; enrollment_id: number; name: string; student_number: string; seat_number: number; final_grade: string | null }>(
    `SELECT c.course_id,c.code,c.section,e.enrollment_id,concat_ws(' ',p.per_fname,p.per_lname) AS name,
        s.student_number,e.seat_number,e.final_grade FROM course c JOIN enrollment e USING(course_id)
      JOIN student s ON s.per_id=e.student_id JOIN person p USING(per_id)
      WHERE c.teacher_id=$1 AND e.status='Enrolled' ORDER BY c.code,c.section,e.seat_number`, [teacher],
  )).rows;
}
