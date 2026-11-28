import type { PoolClient } from "pg";

// Trusted SQL identifiers, never supplied by the browser. Call only inside
// the serialized write transaction. The table lock also excludes other SQL
// writers during allocation, and covers the empty-table case.
const identifiers = {
  accepted_answer: "accepted_answer_id",
  assignment: "assign_id",
  assignment_statistics: "assign_stat_id",
  attempt: "attempt_id",
  course: "course_id",
  course_assistant: "assistant_id",
  course_statistics: "course_stat_id",
  enrollment: "enrollment_id",
  hint: "hint_id",
  hint_authoring_log: "log_id",
  hint_authoring_session: "session_id",
  hint_feedback: "feedback_id",
  hint_request: "request_id",
  module: "module_id",
  module_statistics: "module_stat_id",
  question: "question_id",
  question_option: "option_id",
  question_statistics: "question_stat_id",
  resource: "resource_id",
  submission: "submission_id",
} as const;

export async function nextId(client: PoolClient, table: keyof typeof identifiers) {
  const key = identifiers[table];
  await client.query(`LOCK TABLE public.${table} IN SHARE ROW EXCLUSIVE MODE`);
  const { rows } = await client.query<{ id: number }>(
    `SELECT (greatest(coalesce(max(${key}), 0), 0)::bigint + 1)::integer AS id FROM public.${table}`,
  );
  return rows[0].id;
}
