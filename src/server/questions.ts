import { transaction } from "@/lib/db";
import { choose, FormError, must, numberField, optionalNumber, text } from "@/lib/lms";
import * as repo from "./repositories/questions";

export const questionKinds = ["MCQ", "Short answer", "Essay"] as const;
export const difficulties = ["Easy", "Medium", "Hard"] as const;

export function normalizeAnswer(answer: string) {
  return answer.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

function questionSubtype(form: FormData, kind: repo.QuestionKind) {
  if (kind === "MCQ") {
    const multiple = form.get("multiple") === "1";
    const submitted = form.getAll("option");
    if (submitted.length > 26) throw new FormError("Use up to 26 answer options.");
    const correct = new Set(form.getAll("correct"));
    const options = submitted.map((raw, index) => {
      const value = String(raw).trim();
      if (value.length > 500) throw new FormError("Use up to 500 characters per option.");
      const selected = correct.has(String(index));
      if (!value && selected) throw new FormError("Enter text for every correct option.");
      return { text: value, correct: selected };
    }).filter((option) => option.text);
    const count = options.filter((option) => option.correct).length;
    if (options.length < 2 || count < 1 || (!multiple && count !== 1)) {
      throw new FormError("Add at least two options and mark the correct answer or answers.");
    }
    return { kind, multiple, options };
  }
  if (kind === "Short answer") {
    const model = text(form, "model", "Model answer", 2000);
    const accepted = text(form, "accepted", "Accepted answers", 12000, false).split(/\r?\n/).map((a) => a.trim()).filter(Boolean);
    if (accepted.some((a) => a.length > 500) || new Set(accepted.map(normalizeAnswer)).size !== accepted.length) {
      throw new FormError("Enter one distinct accepted answer per line, up to 500 characters each.");
    }
    return { kind, model, accepted };
  }
  const min = optionalNumber(form, "min", "Minimum words", 0, 32767);
  const max = optionalNumber(form, "max", "Maximum words", 0, 32767);
  if (min !== null && max !== null && max < min) throw new FormError("Maximum words must be at least the minimum.");
  return { kind, min, max };
}

export async function manageQuestion(teacher: number, questionId: number | null, form: FormData) {
  const kind = choose(form.get("kind"), questionKinds);
  const data = {
    prompt: text(form, "prompt", "Question", 2000),
    difficulty: choose(form.get("difficulty"), difficulties),
    points: numberField(form, "points", "Points", 0, 9999.99, 2),
    rubric: text(form, "rubric", "Grading rubric", 1000, false) || null,
    subtype: questionSubtype(form, kind),
  };
  return transaction(async (client) => {
    if (questionId !== null) {
      const current = must(await repo.teacherQuestion(teacher, questionId, client));
      if (current.kind !== kind) throw new FormError("Create a new question to use a different question type.");
      if (current.locked) {
        throw new FormError("Create a new question to revise a published or attempted question.");
      }
    }
    return repo.saveQuestion(client, teacher, questionId, data);
  });
}
