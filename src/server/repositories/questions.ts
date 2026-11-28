import type { PoolClient } from "pg";
import { query } from "@/lib/db";
import { nextId } from "./ids";

export type QuestionKind = "MCQ" | "Short answer" | "Essay";
export type Option = { option_id: number; label: string; text: string; correct: boolean };
export type Question = {
  question_id: number;
  author_teacher_id: number;
  question_text: string;
  kind: QuestionKind;
  difficulty: string;
  points: string;
  grading_rubric: string | null;
  multiple: boolean;
  model_answer: string | null;
  min_words: number | null;
  max_words: number | null;
  options: Option[];
  accepted: string[];
  locked: boolean;
};
export type PublicQuestion = Omit<Question, "author_teacher_id" | "grading_rubric" | "model_answer" | "accepted" | "locked" | "options"> & {
  options: Omit<Option, "correct">[];
};
type QuestionDraft = {
  prompt: string;
  difficulty: string;
  points: number;
  rubric: string | null;
  subtype:
    | { kind: "MCQ"; multiple: boolean; options: { text: string; correct: boolean }[] }
    | { kind: "Short answer"; model: string; accepted: string[] }
    | { kind: "Essay"; min: number | null; max: number | null };
};

const subtype = `
  LEFT JOIN mcq_question mc USING (question_id)
  LEFT JOIN short_answer_question sa USING (question_id)
  LEFT JOIN essay_question es USING (question_id)`;

const validSubtype = "num_nonnulls(mc.question_id, sa.question_id, es.question_id) = 1";

const kind = `CASE WHEN mc.question_id IS NOT NULL THEN 'MCQ' WHEN sa.question_id IS NOT NULL THEN 'Short answer' ELSE 'Essay' END AS kind`;
const common = `q.question_id, q.question_text, q.points, q.difficulty, mc.allows_multiple_answers = 1 AS multiple,
  es.min_words, es.max_words, ${kind}`;

const privateFields = `q.author_teacher_id, q.grading_rubric, sa.model_answer,
  (EXISTS (SELECT 1 FROM attempt t WHERE t.question_id = q.question_id) OR EXISTS (
    SELECT 1 FROM assignment_question aq JOIN assignment a USING(assign_id)
    WHERE aq.question_id=q.question_id AND a.status <> 'Draft')) AS locked,
  coalesce((SELECT jsonb_agg(aa.answer_text ORDER BY aa.accepted_answer_id) FROM accepted_answer aa WHERE aa.question_id=q.question_id),'[]') AS accepted`;

function options(includeAnswers: boolean) {
  return `coalesce((SELECT jsonb_agg(jsonb_build_object('option_id', o.option_id,
    'label', o.option_label, 'text', o.option_text${includeAnswers ? ", 'correct', o.is_correct = 1" : ""})
    ORDER BY o.option_label, o.option_id)
    FROM question_option o WHERE o.question_id=q.question_id),'[]') AS options`;
}

export async function questionBank(teacher: number, search = "", page = 0) {
  type BankItem = Pick<Question, "question_id" | "question_text" | "kind" | "difficulty" | "points">;
  return (await query<BankItem>(
    `SELECT q.question_id,q.question_text,q.points,q.difficulty,${kind}
     FROM question q ${subtype} WHERE q.author_teacher_id = $1 AND ${validSubtype}
     AND ($2 = '' OR strpos(lower(q.question_text), lower($2)) > 0)
     ORDER BY q.question_id DESC LIMIT 21 OFFSET $3`, [teacher, search, page * 20],
  )).rows;
}

export async function availableQuestions(teacher: number) {
  return (await query<Pick<Question, "question_id" | "question_text" | "points">>(
    `SELECT q.question_id, q.question_text, q.points FROM question q ${subtype}
     WHERE q.author_teacher_id = $1 AND ${validSubtype} ORDER BY q.question_id DESC`, [teacher],
  )).rows;
}

export async function teacherQuestion(teacher: number, question: number, client?: PoolClient) {
  const sql = `SELECT ${common}, ${privateFields}, ${options(true)}
    FROM question q ${subtype}
    WHERE q.author_teacher_id=$1 AND q.question_id=$2 AND ${validSubtype}`;
  return (client ? await client.query<Question>(sql, [teacher, question]) : await query<Question>(sql, [teacher, question]))
    .rows[0] ?? null;
}

export async function assignmentOutline(assignment: number) {
  return (await query<Pick<PublicQuestion, "question_id" | "question_text" | "points" | "kind"> & { position: number }>(
    `SELECT q.question_id,q.question_text,q.points,${kind},aq.position
     FROM question q ${subtype} JOIN assignment_question aq ON aq.question_id=q.question_id
     WHERE aq.assign_id=$1 AND ${validSubtype} ORDER BY aq.position`, [assignment],
  )).rows;
}

export async function assignmentQuestions(assignment: number, question: number | null = null) {
  return (await query<PublicQuestion & { position: number }>(
    `SELECT ${common}, aq.position, ${options(false)}
     FROM question q ${subtype} JOIN assignment_question aq ON aq.question_id = q.question_id
     WHERE aq.assign_id=$1 AND ($2::int IS NULL OR aq.question_id=$2) AND ${validSubtype} ORDER BY aq.position`, [assignment, question],
  )).rows;
}

export async function assignmentAnswerKeys(assignment: number, questions: number[], client: PoolClient | null = null) {
  if (!questions.length) return [];
  const sql = `SELECT ${common}, ${privateFields}, ${options(true)}
    FROM question q ${subtype} JOIN assignment_question aq ON aq.question_id=q.question_id
    WHERE aq.assign_id=$1 AND aq.question_id=ANY($2::int[]) AND ${validSubtype}`;
  const result = client ? await client.query<Question>(sql, [assignment, questions]) : await query<Question>(sql, [assignment, questions]);
  return result.rows;
}

export async function questionForAnswer(client: PoolClient | null, assignment: number, question: number) {
  return (await assignmentAnswerKeys(assignment, [question], client))[0] ?? null;
}

export async function saveQuestion(client: PoolClient, teacher: number, questionId: number | null, data: QuestionDraft) {
  const id = questionId ?? await nextId(client, "question");
  const { subtype: variant } = data;
  if (questionId === null) {
    await client.query(
      `INSERT INTO question (question_id,author_teacher_id,question_text,difficulty,points,grading_rubric)
       VALUES ($1,$2,$3,$4,$5,$6)`, [id, teacher, data.prompt, data.difficulty, data.points, data.rubric],
    );
  } else {
    await client.query(
      `UPDATE question SET question_text=$3, difficulty=$4, points=$5, grading_rubric=$6
       WHERE question_id=$1 AND author_teacher_id=$2`, [id, teacher, data.prompt, data.difficulty, data.points, data.rubric],
    );
  }
  switch (variant.kind) {
    case "MCQ":
      await client.query(
        `INSERT INTO mcq_question (question_id,allows_multiple_answers) VALUES ($1,$2)
         ON CONFLICT (question_id) DO UPDATE SET allows_multiple_answers=excluded.allows_multiple_answers`,
        [id, Number(variant.multiple)],
      );
      if (questionId !== null) await client.query("DELETE FROM question_option WHERE question_id=$1", [id]);
      for (const [index, option] of variant.options.entries()) {
        await client.query(
          "INSERT INTO question_option (option_id,question_id,option_label,option_text,is_correct) VALUES ($1,$2,$3,$4,$5)",
          [await nextId(client, "question_option"), id, String.fromCharCode(65 + index), option.text, Number(option.correct)],
        );
      }
      break;
    case "Short answer":
      await client.query(
        `INSERT INTO short_answer_question (question_id,model_answer) VALUES ($1,$2)
         ON CONFLICT (question_id) DO UPDATE SET model_answer=excluded.model_answer`, [id, variant.model],
      );
      if (questionId !== null) await client.query("DELETE FROM accepted_answer WHERE question_id=$1", [id]);
      for (const accepted of variant.accepted) {
        await client.query("INSERT INTO accepted_answer (accepted_answer_id,question_id,answer_text) VALUES ($1,$2,$3)",
          [await nextId(client, "accepted_answer"), id, accepted]);
      }
      break;
    case "Essay":
      await client.query(
        `INSERT INTO essay_question (question_id,min_words,max_words) VALUES ($1,$2,$3)
         ON CONFLICT (question_id) DO UPDATE SET min_words=excluded.min_words,max_words=excluded.max_words`,
        [id, variant.min, variant.max],
      );
      break;
  }
  return id;
}
