// Practice and feedback notes the demo instructors have given (FR-041):
// to one student, to a whole section, and a note without practice.
import { db, dayAt, sid } from "./db";
import { conceptId } from "./learning";
import type { CourseCode, SeedPeople } from "./people";

type SeedAssigned = {
  key: string;
  code: CourseCode;
  by: string;
  /** A student's email, or a section key such as "CSC 2302/Section A". */
  to: string;
  concept?: string;
  note: string;
  /** Days from today (negative = past) and UTC hour. */
  day: number;
  hour: number;
};

export const ASSIGNED: SeedAssigned[] = [
  {
    // Amine finished a practice session on nested loops the day after: "Done".
    key: "amine-nested-loops",
    code: "CSC 2302",
    by: "leila.benali@schola.test",
    to: "amine.tazi@schola.test",
    concept: "Nested loops",
    note: "In Quiz 2 you added the costs of nested loops instead of multiplying them. Work through these questions and open the source slide under each one.",
    day: -2,
    hour: 9,
  },
  {
    // For the whole section: "To do" for everyone who has not practised since.
    key: "dsa-section-recursion",
    code: "CSC 2302",
    by: "leila.benali@schola.test",
    to: "CSC 2302/Section A",
    concept: "Recursion",
    note: "Many of you lost points on recursion. Practise these questions before the next quiz and pay attention to the base case.",
    day: -1,
    hour: 8,
  },
  {
    // Sara has an unfinished practice session on this concept: "Started".
    key: "sara-security-dilemma",
    code: "IR 1301",
    by: "leila.benali@schola.test",
    to: "sara.idrissi@schola.test",
    concept: "Security dilemma",
    note: "Your last check described the security dilemma as planning an attack. Try these questions and focus on why defensive steps can look threatening to others.",
    day: -2,
    hour: 10,
  },
  {
    // A feedback note on its own, from the co-instructor.
    key: "amine-acc-note",
    code: "ACC 2301",
    by: "hassan.mernissi@schola.test",
    to: "amine.tazi@schola.test",
    note: "Most of the points you lost in Quiz 1 were on revenue recognition. Come to office hours if the practice questions do not clear it up.",
    day: -3,
    hour: 11,
  },
];

export async function seedAssigned(people: SeedPeople) {
  for (const item of ASSIGNED) {
    const id = sid("assigned", item.key);
    const toSection = people.sectionId.get(item.to);
    const data = {
      courseId: people.courseId.get(item.code)!,
      conceptId: item.concept ? conceptId(item.code, item.concept) : null,
      sectionId: toSection ?? null,
      studentId: toSection ? null : people.userId.get(item.to)!,
      note: item.note,
      assignedById: people.userId.get(item.by)!,
      createdAt: dayAt(item.day, item.hour),
    };
    await db.assignedPractice.upsert({ where: { id }, update: data, create: { id, ...data } });
  }
  return { assigned: ASSIGNED.length };
}
