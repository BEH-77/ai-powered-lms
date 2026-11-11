import { db } from "@/lib/db";
import { aggregatePercent } from "@/lib/privacy";
import { ratingFor } from "@/lib/rating";
import { currentMasteryOfGroup, masteryKey } from "@/server/mastery";

// Class-level statistics for instructors. Callers must have checked that the
// instructor teaches the course (NFR-08). Percentages go through the privacy
// rule, so they are null for groups under five students (NFR-11).

export type ConceptClassStat = {
  conceptId: string;
  conceptName: string;
  emphasized: boolean;
  /** Students of the group currently rated Weak on the concept. */
  weak: number;
  /** Students of the group with any rating for the concept. */
  rated: number;
  groupSize: number;
  /** Share of the group rated Weak, or null when hidden for privacy. */
  percentWeak: number | null;
};

/** Weak counts per published concept of a course, for a group of students. */
export async function weakByConcept(
  courseId: string,
  studentIds: string[]
): Promise<ConceptClassStat[]> {
  const concepts = await db.concept.findMany({
    where: { courseId, status: "PUBLISHED" },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, emphasized: true },
  });
  const mastery = await currentMasteryOfGroup(
    studentIds,
    concepts.map((c) => c.id)
  );
  return concepts.map((concept) => {
    let weak = 0;
    let rated = 0;
    for (const studentId of studentIds) {
      const value = mastery.get(masteryKey(studentId, concept.id));
      if (value == null) continue;
      rated += 1;
      if (ratingFor(value) === "WEAK") weak += 1;
    }
    return {
      conceptId: concept.id,
      conceptName: concept.name,
      emphasized: concept.emphasized,
      weak,
      rated,
      groupSize: studentIds.length,
      percentWeak: aggregatePercent(weak, studentIds.length),
    };
  });
}
