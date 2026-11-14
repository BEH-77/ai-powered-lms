// Demo student work (FR-048): the closed "Problem Set 3" has seven
// submissions of mixed quality and one draft that was never handed in; the
// open "Response Paper 2" has one submission and one saved draft. Two
// students asked for an approved hint.
import { ASSIGNMENTS, assignmentHintId, assignmentId, assignmentQuestionId } from "./assignments";
import { db, dayAt, emailKey, sid } from "./db";
import type { SeedPeople } from "./people";

type Tier = "strong" | "okay" | "weak" | "none";

/** Answers to Problem Set 3, by question and quality. */
const PROBLEM_SET: Record<Exclude<Tier, "none">, string>[] = [
  {
    strong:
      "O(n^2). The inner loop runs n times for each of the n passes of the outer loop, so the costs multiply: n times n.",
    okay: "O(n^2) because there are two loops.",
    weak: "O(2n), which is O(n). The first loop costs n and the second loop costs n, so I add them.",
  },
  {
    strong:
      "The base case is the input for which the function answers directly, without calling itself. For factorial it is n = 0, where the result is 1. Without a base case the function keeps calling itself with smaller and smaller numbers and never stops, until the call stack overflows.",
    okay: "The base case stops the recursion. In factorial it is when n is 1.",
    weak: "The base case is the first line of the function. If it is missing the function returns 0.",
  },
  {
    strong:
      "def sum_list(values):\n    if len(values) == 0:\n        return 0\n    return values[0] + sum_list(values[1:])\n\nThere is one call per element, so the time complexity is O(n) calls.",
    okay: "def sum_list(values):\n    if len(values) == 1:\n        return values[0]\n    return values[0] + sum_list(values[1:])\n\nTime complexity is O(n).",
    weak: "def sum_list(values):\n    total = 0\n    for v in values:\n        total = total + v\n    return total\n\nO(n)",
  },
];

type SeedSubmission = {
  /** Key of the assignment in ./assignments.ts. */
  key: string;
  student: string;
  /** One answer per question, in order. */
  answers: string[];
  /** Submitted this many days from today at this UTC hour; null = saved draft only. */
  submitted: { day: number; hour: number } | null;
  /** 0-based [question, hint] pairs the student asked for. */
  hints?: [number, number][];
};

function problemSet(
  student: string,
  tiers: [Tier, Tier, Tier],
  submitted: SeedSubmission["submitted"],
  hints?: [number, number][]
): SeedSubmission {
  return {
    key: "dsa-problem-set-3",
    student,
    answers: tiers.map((tier, index) => (tier === "none" ? "" : PROBLEM_SET[index][tier])),
    submitted,
    hints,
  };
}

export const SUBMISSIONS: SeedSubmission[] = [
  // Amine adds the costs of nested loops, as in Quiz 2.
  problemSet("amine.tazi@schola.test", ["weak", "okay", "okay"], { day: -3, hour: 19 }),
  problemSet("karim.fassi@schola.test", ["strong", "strong", "okay"], { day: -4, hour: 15 }),
  problemSet("yasmine.alaoui@schola.test", ["strong", "strong", "strong"], { day: -5, hour: 10 }),
  problemSet("hamza.bennani@schola.test", ["okay", "weak", "weak"], { day: -2, hour: 20 }, [[2, 0]]),
  problemSet("youssef.elamrani@schola.test", ["okay", "okay", "strong"], { day: -3, hour: 11 }),
  problemSet("imane.lahlou@schola.test", ["weak", "weak", "okay"], { day: -2, hour: 18 }),
  // Mehdi left the last question empty.
  problemSet("mehdi.sqalli@schola.test", ["strong", "okay", "none"], { day: -3, hour: 21 }),
  // Omar saved a draft and never submitted it.
  problemSet("omar.chraibi@schola.test", ["okay", "none", "none"], null),
  {
    key: "ir-response-paper-2",
    student: "lina.amrani@schola.test",
    answers: [
      "Realists say states cooperate only when it serves their own security, because no authority above them can enforce a promise (Reading 4, p. 3). Liberal institutionalists agree that states are self-interested but argue that institutions make cooperation rational: they share information and make cheating visible (Lecture 6, slide 5). The climate negotiations discussed in class fit the institutionalist view better, since states kept reporting their emissions even without sanctions. A realist would answer that the largest states only joined once the terms suited them, which is a fair objection, but it does not explain why smaller states complied.",
    ],
    submitted: { day: -1, hour: 16 },
    hints: [[0, 0]],
  },
  {
    key: "ir-response-paper-2",
    student: "sara.idrissi@schola.test",
    answers: [
      "Realism says that states look after their own security first. Liberal institutionalism says institutions help states trust each other. (to finish: example from class)",
    ],
    submitted: null,
  },
];

export async function seedSubmissions(people: SeedPeople) {
  for (const item of SUBMISSIONS) {
    const assignment = ASSIGNMENTS.find((a) => a.key === item.key)!;
    const studentId = people.userId.get(item.student)!;
    const id = sid("submission", item.key, emailKey(item.student));
    const submittedAt = item.submitted ? dayAt(item.submitted.day, item.submitted.hour) : null;
    const savedAt = submittedAt ?? dayAt(-2, 14);
    const data = {
      assignmentId: assignmentId(item.key),
      studentId,
      submittedAt,
      createdAt: new Date(savedAt.getTime() - 3_600_000),
      updatedAt: savedAt,
    };
    await db.submission.upsert({ where: { id }, update: data, create: { id, ...data } });

    for (const [position, text] of item.answers.entries()) {
      const key = { submissionId: id, questionId: assignmentQuestionId(item.key, position) };
      await db.submissionAnswer.upsert({
        where: { submissionId_questionId: key },
        update: { text },
        create: { ...key, text },
      });
    }
    for (const [question, hint] of item.hints ?? []) {
      const useId = sid("assignment-hint-use", item.key, emailKey(item.student), String(question + 1), String(hint + 1));
      const use = {
        studentId,
        hintId: assignmentHintId(assignment.key, question, hint),
        sessionId: null,
        createdAt: new Date(savedAt.getTime() - 1_800_000),
      };
      await db.hintUsage.upsert({ where: { id: useId }, update: use, create: { id: useId, ...use } });
    }
  }
  return {
    submitted: SUBMISSIONS.filter((s) => s.submitted !== null).length,
    drafts: SUBMISSIONS.filter((s) => s.submitted === null).length,
  };
}
