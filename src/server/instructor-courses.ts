import { weakAlerts, type WeakAlert } from "@/lib/alerts";
import { db } from "@/lib/db";
import { canShowAggregate } from "@/lib/privacy";
import { weakByConcept } from "@/server/class-stats";
import { countFeedbackDrafts } from "@/server/feedback";
import { countDraftGrades, countGradesToRelease } from "@/server/grading";
import { countProposedInsights } from "@/server/insights";

// What an instructor sees about their own courses (WF-08). Every query
// starts from CourseInstructor, so other instructors' courses never appear
// (NFR-08).

export type InstructorSection = {
  id: string;
  name: string;
  weakAlertThreshold: number;
  studentIds: string[];
};

export type InstructorCourse = {
  id: string;
  code: string;
  title: string;
  term: string;
  sections: InstructorSection[];
  /** Distinct students across all sections. */
  studentCount: number;
};

export async function getInstructorCourses(instructorId: string): Promise<InstructorCourse[]> {
  const courses = await db.course.findMany({
    where: { instructors: { some: { userId: instructorId } } },
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      title: true,
      term: true,
      sections: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          weakAlertThreshold: true,
          enrollments: { select: { userId: true } },
        },
      },
    },
  });
  return courses.map((course) => {
    const sections = course.sections.map((s) => ({
      id: s.id,
      name: s.name,
      weakAlertThreshold: s.weakAlertThreshold,
      studentIds: s.enrollments.map((e) => e.userId),
    }));
    return {
      id: course.id,
      code: course.code,
      title: course.title,
      term: course.term,
      sections,
      studentCount: new Set(sections.flatMap((s) => s.studentIds)).size,
    };
  });
}

export type SectionAlert = WeakAlert & {
  courseId: string;
  courseTitle: string;
  sectionId: string;
  sectionName: string;
  threshold: number;
};

/** FR-039 alerts for all sections of the given courses, worst first. */
export async function getWeakAlerts(courses: InstructorCourse[]): Promise<{
  alerts: SectionAlert[];
  /** Sections too small for class statistics (NFR-11). */
  hiddenSections: number;
}> {
  const alerts: SectionAlert[] = [];
  let hiddenSections = 0;
  for (const course of courses) {
    for (const section of course.sections) {
      if (section.studentIds.length === 0) continue;
      if (!canShowAggregate(section.studentIds.length)) {
        hiddenSections += 1;
        continue;
      }
      const stats = await weakByConcept(course.id, section.studentIds);
      for (const alert of weakAlerts(section.studentIds.length, section.weakAlertThreshold, stats)) {
        alerts.push({
          ...alert,
          courseId: course.id,
          courseTitle: course.title,
          sectionId: section.id,
          sectionName: section.name,
          threshold: section.weakAlertThreshold,
        });
      }
    }
  }
  alerts.sort((a, b) => b.percent - a.percent);
  return { alerts, hiddenSections };
}

export type ReviewQueue = {
  /** Things waiting for the instructor, with where to review them. */
  items: { label: string; count: number; href: string }[];
  total: number;
};

/**
 * Work waiting for the instructor's review. Later phases add their queues
 * here (generated questions, draft grades, feedback drafts, insights).
 */
export async function getReviewQueue(courses: InstructorCourse[]): Promise<ReviewQueue> {
  const courseIds = courses.map((c) => c.id);
  const proposedConcepts = await db.concept.groupBy({
    by: ["courseId"],
    where: { courseId: { in: courseIds }, status: "PROPOSED" },
    _count: true,
  });
  const items: ReviewQueue["items"] = [];
  const conceptCount = proposedConcepts.reduce((sum, row) => sum + row._count, 0);
  if (conceptCount > 0) {
    items.push({
      label: `${conceptCount} proposed concept${conceptCount === 1 ? "" : "s"}`,
      count: conceptCount,
      href: `/instructor/courses/${proposedConcepts[0].courseId}/materials`,
    });
  }
  const proposedQuestions = await db.question.groupBy({
    by: ["courseId"],
    where: { courseId: { in: courseIds }, status: "PROPOSED" },
    _count: true,
    orderBy: { _count: { id: "desc" } },
  });
  const questionCount = proposedQuestions.reduce((sum, row) => sum + row._count, 0);
  if (questionCount > 0) {
    items.unshift({
      label: `${questionCount} generated question${questionCount === 1 ? "" : "s"}`,
      count: questionCount,
      href: `/instructor/courses/${proposedQuestions[0].courseId}/questions`,
    });
  }
  const proposedInsights = await countProposedInsights(courseIds);
  const insightCount = proposedInsights.reduce((sum, row) => sum + row._count, 0);
  if (insightCount > 0) {
    items.push({
      label: `${insightCount} proposed insight${insightCount === 1 ? "" : "s"}`,
      count: insightCount,
      href: `/instructor/insights?course=${proposedInsights[0].courseId}`,
    });
  }
  // Draft corrections wait for approval before anything reaches a student (FR-049).
  const draftGrades = await countDraftGrades(courseIds);
  if (draftGrades > 0) {
    items.unshift({
      label: `${draftGrades} draft correction${draftGrades === 1 ? "" : "s"}`,
      count: draftGrades,
      href: "/instructor/grading",
    });
  }
  // Individual feedback drafts wait for the instructor's edit and approval (FR-064).
  const feedbackDrafts = await countFeedbackDrafts(courseIds);
  if (feedbackDrafts > 0) {
    items.push({
      label: `${feedbackDrafts} feedback draft${feedbackDrafts === 1 ? "" : "s"}`,
      count: feedbackDrafts,
      href: "/instructor/grading",
    });
  }
  // Approved corrections reach the students only when they are released (FR-055).
  const toRelease = await countGradesToRelease(courseIds);
  if (toRelease > 0) {
    items.push({
      label: `${toRelease} approved grade${toRelease === 1 ? "" : "s"} to release`,
      count: toRelease,
      href: "/instructor/grading",
    });
  }
  return { items, total: items.reduce((sum, item) => sum + item.count, 0) };
}
