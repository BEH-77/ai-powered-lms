import { db } from "@/lib/db";

// "Current" mastery is the most recent MasteryRecord for a student and a
// concept. It is always read through these helpers.

/** Current mastery of one student: concept id → value (missing = not rated yet). */
export async function currentMastery(
  studentId: string,
  conceptIds: string[]
): Promise<Map<string, number>> {
  if (conceptIds.length === 0) return new Map();
  const rows = await db.masteryRecord.findMany({
    where: { studentId, conceptId: { in: conceptIds } },
    orderBy: { recordedAt: "desc" },
    distinct: ["conceptId"],
    select: { conceptId: true, value: true },
  });
  return new Map(rows.map((r) => [r.conceptId, r.value]));
}

/** Current mastery of many students: "studentId|conceptId" → value. */
export async function currentMasteryOfGroup(
  studentIds: string[],
  conceptIds: string[]
): Promise<Map<string, number>> {
  if (studentIds.length === 0 || conceptIds.length === 0) return new Map();
  const rows = await db.masteryRecord.findMany({
    where: { studentId: { in: studentIds }, conceptId: { in: conceptIds } },
    orderBy: { recordedAt: "desc" },
    distinct: ["studentId", "conceptId"],
    select: { studentId: true, conceptId: true, value: true },
  });
  return new Map(rows.map((r) => [masteryKey(r.studentId, r.conceptId), r.value]));
}

export function masteryKey(studentId: string, conceptId: string): string {
  return `${studentId}|${conceptId}`;
}
