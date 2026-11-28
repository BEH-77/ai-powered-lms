import type { PoolClient } from "pg";
import { query } from "@/lib/db";
import { nextId } from "./ids";

export type Hint = { hint_id: number; hint_level: number; content: string; source: string };
export type HintSession = {
  session_id: number; question_id: number; teacher_id: number; started_at: string; status: string;
  hint_id: number | null; hint_level: number | null; content: string | null;
};
export type Turn = { turn_number: number; speaker: string; message: string; logged_at: string };
export type HintFeedback = { feedback_id: number; hint_id: number; rating: number; comment: string | null; created_at: string };
export type HintLevel = { hint_id: number; hint_level: number; content: string | null; requested_at: string | null };

export async function listHints(question: number) {
  return (await query<Hint>(
    "SELECT hint_id,hint_level,content,source FROM hint WHERE question_id=$1 ORDER BY hint_level,hint_id DESC", [question],
  )).rows;
}

export async function sessions(teacher: number, question: number) {
  return (await query<HintSession>(
    `SELECT hs.session_id,hs.question_id,hs.teacher_id,hs.started_at,hs.status,h.hint_id,h.hint_level,h.content FROM hint_authoring_session hs
     LEFT JOIN hint_session_output ho USING (session_id)
     LEFT JOIN hint h ON h.hint_id=ho.hint_id AND h.question_id=hs.question_id
     WHERE hs.teacher_id=$1 AND hs.question_id=$2 ORDER BY hs.started_at DESC,hs.session_id DESC`, [teacher, question],
  )).rows;
}

export async function sessionFor(teacher: number, sessionId: number, client?: PoolClient) {
  const sql = `
    SELECT hs.session_id,hs.question_id,hs.teacher_id,hs.started_at,hs.status,h.hint_id,h.hint_level,h.content FROM hint_authoring_session hs
    JOIN question q ON q.question_id=hs.question_id AND q.author_teacher_id=hs.teacher_id
    LEFT JOIN hint_session_output ho USING (session_id)
    LEFT JOIN hint h ON h.hint_id=ho.hint_id AND h.question_id=hs.question_id
    WHERE hs.teacher_id=$1 AND hs.session_id=$2`;
  const result = client ? await client.query<HintSession>(sql, [teacher, sessionId]) : await query<HintSession>(sql, [teacher, sessionId]);
  return result.rows[0] ?? null;
}

export async function conversation(session: number, client?: PoolClient) {
  const sql = `SELECT turn_number,speaker,message,logged_at FROM hint_authoring_log
    WHERE session_id=$1 ORDER BY turn_number`;
  return (client ? await client.query<Turn>(sql, [session]) : await query<Turn>(sql, [session])).rows;
}

export async function feedback(teacher: number, question: number, limit = 100) {
  return (await query<HintFeedback>(
    `SELECT hf.feedback_id,hf.hint_id,hf.rating,hf.comment,hf.created_at
     FROM hint_feedback hf JOIN hint h USING (hint_id) JOIN question q USING (question_id)
     WHERE q.author_teacher_id=$1 AND h.question_id=$2
     ORDER BY hf.created_at DESC,hf.feedback_id DESC LIMIT $3`, [teacher, question, limit],
  )).rows;
}

export async function referencesForQuestion(teacher: number, question: number) {
  return (await query<{ title: string; description: string | null; module_title: string }>(
    `SELECT DISTINCT r.title,r.description,m.title AS module_title
     FROM assignment_question aq JOIN assignment a USING (assign_id) JOIN course c USING (course_id)
     JOIN module_assignment ma USING (assign_id)
     JOIN module m ON m.module_id=ma.module_id AND m.course_id=a.course_id
     JOIN module_resource mr ON mr.module_id=m.module_id
     JOIN resource r ON r.resource_id=mr.resource_id AND r.course_id=a.course_id
     WHERE c.teacher_id=$1 AND aq.question_id=$2 ORDER BY r.title LIMIT 8`, [teacher, question],
  )).rows;
}

export async function createSession(client: PoolClient, teacher: number, question: number, now: string) {
  const id = await nextId(client, "hint_authoring_session");
  await client.query(
    `INSERT INTO hint_authoring_session (session_id,question_id,teacher_id,started_at,status)
     VALUES ($1,$2,$3,$4,'In progress')`, [id, question, teacher, now],
  );
  return id;
}

export async function appendTurn(client: PoolClient, session: number, turn: number, speaker: string, message: string, now: string) {
  await client.query(
    `INSERT INTO hint_authoring_log (log_id,session_id,turn_number,speaker,message,logged_at)
     VALUES ($1,$2,$3,$4,$5,$6)`, [await nextId(client, "hint_authoring_log"), session, turn, speaker, message, now],
  );
}

export async function setSessionStatus(client: PoolClient, session: number, status: string) {
  await client.query("UPDATE hint_authoring_session SET status=$2 WHERE session_id=$1", [session, status]);
}

export async function approveHint(
  client: PoolClient, session: number, question: number, level: number, content: string, source: string,
) {
  const id = await nextId(client, "hint");
  await client.query(
    "INSERT INTO hint (hint_id,question_id,hint_level,content,source) VALUES ($1,$2,$3,$4,$5)",
    [id, question, level, content, source],
  );
  await client.query("INSERT INTO hint_session_output (hint_id,session_id) VALUES ($1,$2)", [id, session]);
}

export async function evaluateHint(
  client: PoolClient, teacher: number, hint: number, rating: number, comment: string | null, now: string,
) {
  return Boolean((await client.query(
    `INSERT INTO hint_feedback (feedback_id,hint_id,teacher_id,rating,comment,created_at)
     SELECT $1,h.hint_id,$2,$3,$4,$5 FROM hint h JOIN question q USING (question_id)
     WHERE h.hint_id=$6 AND q.author_teacher_id=$2`,
    [await nextId(client, "hint_feedback"), teacher, rating, comment, now, hint],
  )).rowCount);
}

export async function availableHints(question: number, submission: number | null, client?: PoolClient) {
  const sql = `
    SELECT DISTINCT ON (h.hint_level) h.hint_id,h.hint_level,
      CASE WHEN seen.requested_at IS NOT NULL THEN h.content END AS content,seen.requested_at
    FROM hint h
    LEFT JOIN LATERAL (SELECT min(hr.requested_at) AS requested_at
      FROM hint_request hr WHERE hr.hint_id=h.hint_id AND hr.submission_id=$2) seen ON true
    WHERE h.question_id=$1
    ORDER BY h.hint_level, seen.requested_at ASC NULLS LAST, h.hint_id DESC`;
  return (client ? await client.query<HintLevel>(sql, [question, submission]) : await query<HintLevel>(sql, [question, submission])).rows;
}

export async function hintLevelsForAssignment(assignment: number, submission: number | null) {
  return (await query<HintLevel & { question_id: number }>(
    `SELECT DISTINCT ON (h.question_id,h.hint_level) h.question_id,h.hint_id,h.hint_level,
       CASE WHEN seen.requested_at IS NOT NULL THEN h.content END AS content,seen.requested_at
     FROM assignment_question aq JOIN hint h USING (question_id)
     LEFT JOIN LATERAL (SELECT min(requested_at) AS requested_at FROM hint_request hr
       WHERE hr.hint_id=h.hint_id AND hr.submission_id=$2) seen ON true
     WHERE aq.assign_id=$1
     ORDER BY h.question_id,h.hint_level,seen.requested_at ASC NULLS LAST,h.hint_id DESC`, [assignment, submission],
  )).rows;
}

export async function recordHintRequest(
  client: PoolClient, submission: number, hint: number, attempt: number | null, now: string,
) {
  const request = await nextId(client, "hint_request");
  await client.query("INSERT INTO hint_request (request_id,submission_id,hint_id,requested_at) VALUES ($1,$2,$3,$4)",
    [request, submission, hint, now]);
  if (attempt !== null) {
    await client.query("INSERT INTO hint_request_attempt (request_id,attempt_id) VALUES ($1,$2)", [request, attempt]);
  }
}
