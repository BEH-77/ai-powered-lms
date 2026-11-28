import { transaction } from "@/lib/db";
import { choose, deadline, FormError, id, must, numberField, text, utcTimestamp } from "@/lib/lms";
import * as repo from "./repositories/assignments";
import { moduleInCourse, ownedCourse } from "./repositories/courses";
import { teacherQuestion } from "./repositories/questions";

export const assignmentTypes = ["Quiz", "Homework", "Case", "Project"] as const;
export const assignmentStatuses = ["Draft", "Published", "Closed"] as const;

export function isAssignmentOpen(row: repo.Assignment, now = utcTimestamp()) {
  return row.status === "Published" && row.is_archived === 0 && now <= row.due_at;
}

export async function manageAssignment(teacher: number, course: number, assignmentId: number | null, form: FormData) {
  const data = {
    title: text(form, "title", "Assignment title", 100),
    description: text(form, "description", "Description", 500, false) || null,
    type: choose(form.get("type"), assignmentTypes),
    status: choose(form.get("status"), assignmentStatuses),
    due: deadline(form.get("due")),
    max: numberField(form, "max", "Maximum score", 0, 9999.99, 2),
    module: form.get("module") ? id(form.get("module")) : null,
  };
  return transaction(async (client) => {
    must(await ownedCourse(teacher, course, client));
    if (data.module !== null) must(await moduleInCourse(client, data.module, course), "Choose a module in this course.");
    if (assignmentId !== null) {
      const existing = must(await repo.teacherAssignment(teacher, assignmentId, client));
      must(existing.course_id === course);
      if (await repo.hasWork(client, assignmentId) && (data.status === "Draft" || Number(existing.maximum_score) !== data.max)) {
        throw new FormError("Keep the maximum score and visibility of assignments with student work.");
      }
    }
    if (data.status !== "Draft") {
      const questions = assignmentId === null ? [] : await repo.composition(client, assignmentId);
      const sum = questions.reduce((total, question) => total + Math.round(Number(question.points) * 100), 0);
      if (!questions.length || sum !== Math.round(data.max * 100)) {
        throw new FormError("A published assignment needs questions whose points add up to its maximum score.");
      }
    }
    return repo.saveAssignment(client, course, assignmentId, data);
  });
}

export async function changeComposition(teacher: number, assignment: number, form: FormData) {
  const command = choose(form.get("command"), ["add", "up", "down", "remove"] as const);
  const question = id(form.get("question"));
  return transaction(async (client) => {
    const row = must(await repo.teacherAssignment(teacher, assignment, client));
    if (row.status !== "Draft" || await repo.hasWork(client, assignment)) {
      throw new FormError("Edit the question order while the assignment is a draft and has no student work.");
    }
    const ids = (await repo.composition(client, assignment)).map((item) => item.question_id);
    const index = ids.indexOf(question);
    if (command === "add") {
      must(await teacherQuestion(teacher, question, client), "Choose a question from your bank.");
      if (index !== -1) throw new FormError("This question is already on the assignment.");
      if (ids.length >= 32767) throw new FormError("This assignment has reached its question limit.");
      ids.push(question);
    } else {
      if (index === -1) throw new FormError("This question is not on the assignment.");
      if (command === "remove") {
        ids.splice(index, 1);
      } else {
        const next = index + (command === "up" ? -1 : 1);
        if (next < 0 || next >= ids.length) return;
        [ids[index], ids[next]] = [ids[next], ids[index]];
      }
    }
    await repo.replaceComposition(client, assignment, ids);
  });
}
