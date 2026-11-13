import { getAi } from "@/lib/ai";
import type { CourseAnswer, CourseFacts } from "@/lib/ai/course-assistant";
import {
  GAP_LABEL,
  cleanQuestion,
  compareCoverage,
  coverageSummary,
  type GapKind,
} from "@/lib/coverage";
import { db } from "@/lib/db";
import { citation, displayTitle, materialHref, rangeLabel } from "@/lib/materials";
import { canShowAggregate } from "@/lib/privacy";
import { studentIdsOf, teachesCourse } from "@/server/access";
import { weakByConcept } from "@/server/class-stats";
import { getClassOverview, insightFilters } from "@/server/insights";

// Course teaching assistant (WF-17: FR-057, FR-058, FR-060 · NFR-08, NFR-11).
//
// Left side: for every concept an assignment covers, the course resources
// mapped to it, what is missing, and a suggested addition. Right side: a saved
// conversation in which Schola answers from the course's saved statistics and
// evidence. Everything here is for instructors of the course only, and no
// answer names a student or shows a statistic of a group under five students.

export type Result = { ok: true; message: string } | { ok: false; error: string };

/** Schola's messages shown on the page: the most recent ones. */
const CHAT_PAGE = 40;

/** "Recurring gap in Nested loops: adds the costs." → "adds the costs". */
function errorLabel(insightTitle: string): string | null {
  const at = insightTitle.indexOf(": ");
  return at < 0 ? null : insightTitle.slice(at + 2).replace(/\.$/, "");
}

/** The class numbers and saved insights the comparison and the chat rest on. */
async function classEvidence(courseId: string) {
  const studentIds = await studentIdsOf({ courseId });
  const hidden = !canShowAggregate(studentIds.length);
  const [stats, insights] = await Promise.all([
    weakByConcept(courseId, studentIds),
    // Nothing about the class is read for a group under five students (NFR-11).
    hidden
      ? []
      : db.insight.findMany({
          where: { courseId, status: { not: "DISMISSED" } },
          orderBy: { affected: "desc" },
          select: {
            conceptId: true,
            title: true,
            detail: true,
            affected: true,
            answered: true,
            status: true,
            _count: { select: { evidence: true } },
          },
        }),
  ]);
  return { students: studentIds.length, hidden, stats, insights };
}

type Evidence = Awaited<ReturnType<typeof classEvidence>>;

/** FR-057: every assignment of the course with its concepts compared with the resources. */
async function compareAssignments(courseId: string) {
  const assignments = await db.assignment.findMany({
    where: { courseId },
    orderBy: [{ status: "desc" }, { title: "asc" }],
    select: {
      id: true,
      title: true,
      status: true,
      materials: { select: { materialId: true } },
      concepts: {
        select: {
          concept: {
            select: {
              id: true,
              name: true,
              description: true,
              // Only resources whose concepts were extracted can be cited.
              sources: {
                where: { material: { status: "PROCESSED" } },
                select: {
                  materialId: true,
                  pageStart: true,
                  pageEnd: true,
                  material: { select: { fileName: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  return assignments.map((assignment) => {
    const concepts = assignment.concepts.map((c) => c.concept);
    const rows = compareCoverage(
      concepts.map(({ id, name, description }) => ({ id, name, description })),
      concepts.flatMap((concept) =>
        concept.sources.map((source) => ({
          conceptId: concept.id,
          materialId: source.materialId,
          fileName: source.material.fileName,
          pageStart: source.pageStart,
          pageEnd: source.pageEnd,
        }))
      ),
      assignment.materials.map((m) => m.materialId)
    );
    return {
      id: assignment.id,
      title: assignment.title,
      status: assignment.status,
      rows,
      summary: coverageSummary(rows),
    };
  });
}

type Compared = Awaited<ReturnType<typeof compareAssignments>>[number];

/** FR-058: the suggested addition for one concept with a gap. */
async function suggestionFor(row: Compared["rows"][number], gap: GapKind, evidence: Evidence) {
  const insight = evidence.insights.find((i) => i.conceptId === row.id);
  return getAi().suggestResourceAddition({
    concept: { name: row.name, description: row.description },
    gap,
    // The typical error comes from the saved class insight, when there is one.
    misconception: insight ? errorLabel(insight.title) : null,
    source: row.sources[0] ? citation(row.sources[0]) : null,
  });
}

/** What the class data says about a concept, in one line; null when there is nothing to show. */
function evidenceLine(conceptId: string, evidence: Evidence): string | null {
  if (evidence.hidden) return null;
  const insight = evidence.insights.find((i) => i.conceptId === conceptId);
  if (insight) {
    return `${insight.affected} of ${insight.answered} students made a recurring error on it in practice.`;
  }
  const stat = evidence.stats.find((s) => s.conceptId === conceptId);
  return stat && stat.weak > 0
    ? `${stat.weak} of ${stat.groupSize} students are currently rated weak on it.`
    : null;
}

async function chatMessages(courseId: string, instructorId: string) {
  const rows = await db.courseChatMessage.findMany({
    where: { courseId, userId: instructorId },
    orderBy: { seq: "desc" },
    take: CHAT_PAGE,
    select: {
      id: true,
      author: true,
      text: true,
      headline: true,
      linkLabel: true,
      linkHref: true,
      createdAt: true,
    },
  });
  return rows.reverse();
}

/**
 * Everything the WF-17 screen shows for one course, or null when the
 * instructor does not teach it (NFR-08). `assignmentId` chooses the
 * assignment to compare; by default the first one with a gap.
 */
export async function getCourseAssistant(
  instructorId: string,
  courseId: string,
  options: { assignmentId?: string } = {}
) {
  const course = await db.course.findFirst({
    where: { id: courseId, instructors: { some: { userId: instructorId } } },
    select: { id: true, code: true, title: true },
  });
  if (!course) return null;
  const [compared, evidence, messages] = await Promise.all([
    compareAssignments(courseId),
    classEvidence(courseId),
    chatMessages(courseId, instructorId),
  ]);
  const chosen =
    compared.find((a) => a.id === options.assignmentId) ??
    compared.find((a) => a.summary.gaps > 0) ??
    compared[0] ??
    null;

  const selected = chosen && {
    id: chosen.id,
    title: chosen.title,
    status: chosen.status,
    summary: chosen.summary,
    rows: await Promise.all(
      chosen.rows.map(async (row) => ({
        conceptId: row.id,
        conceptName: row.name,
        sources: row.sources.map((source) => ({
          key: `${source.materialId}-${source.pageStart}`,
          label: `${displayTitle(source.fileName)}, ${rangeLabel(source.fileName, source.pageStart, source.pageEnd)}`,
          href: materialHref(source.materialId, source.pageStart),
          linked: source.linked,
        })),
        gap: row.gap,
        gapLabel: row.gap ? GAP_LABEL[row.gap] : null,
        /** FR-058: only for a concept with a gap. */
        suggestion: row.gap ? await suggestionFor(row, row.gap, evidence) : null,
        evidence: evidenceLine(row.id, evidence),
      }))
    ),
  };

  // One-click questions: about the concept with the best-documented error, or the weakest one.
  // None for a course under five students: its class statistics are hidden (NFR-11).
  const lead = evidence.hidden
    ? undefined
    : (evidence.insights[0]?.conceptId ??
      [...evidence.stats].sort((a, b) => (b.percentWeak ?? -1) - (a.percentWeak ?? -1))[0]?.conceptId);
  const leadName = evidence.stats.find((s) => s.conceptId === lead)?.conceptName;
  return {
    course,
    assignments: compared.map((a) => ({
      id: a.id,
      title: a.title,
      status: a.status,
      concepts: a.summary.concepts,
      gaps: a.summary.gaps,
    })),
    selected,
    chat: {
      messages,
      prompts: [
        ...(leadName ? [`Why are students missing ${leadName}?`] : []),
        "Which concepts are the weakest?",
        "What about earlier assignments and quizzes?",
        "Where are the gaps in the course resources?",
      ],
    },
  };
}

export type CourseAssistant = NonNullable<Awaited<ReturnType<typeof getCourseAssistant>>>;

/**
 * FR-060: the saved statistics and evidence of one course, as the chat may
 * use them. For a course under five students it holds no class numbers at all.
 */
export async function courseFacts(courseId: string): Promise<CourseFacts> {
  const [course, evidence, compared, filters, roster] = await Promise.all([
    db.course.findUniqueOrThrow({ where: { id: courseId }, select: { code: true } }),
    classEvidence(courseId),
    compareAssignments(courseId),
    insightFilters(courseId),
    db.user.findMany({
      where: { enrollments: { some: { section: { courseId } } } },
      select: { name: true },
    }),
  ]);

  // Graded work, oldest first; each piece keeps its own privacy rule.
  const graded = [
    ...filters.assessments.map((a) => ({ id: a.id, kind: "assessment" as const, title: a.title, at: a.scheduledAt })),
    ...filters.assignments.map((a) => ({ id: a.id, kind: "assignment" as const, title: a.title, at: a.dueAt })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const work = evidence.hidden
    ? []
    : await Promise.all(
        graded.map(async (piece) => {
          const overview = await getClassOverview(
            courseId,
            piece.kind === "assignment" ? { assignmentId: piece.id } : { assessmentId: piece.id }
          );
          return {
            id: piece.id,
            kind: piece.kind,
            title: piece.title,
            concepts: overview.weak.map((row) => ({
              conceptId: row.conceptId,
              weak: row.weak,
              students: row.students,
              percentWeak: row.percentWeak,
              percentLost: row.percentLost,
            })),
          };
        })
      );

  const gaps = await Promise.all(
    compared.flatMap((assignment) =>
      assignment.rows.flatMap((row) =>
        row.gap
          ? [
              (async (gap: GapKind) => ({
                assignmentTitle: assignment.title,
                conceptId: row.id,
                conceptName: row.name,
                gap: GAP_LABEL[gap],
                suggestion: await suggestionFor(row, gap, evidence),
              }))(row.gap),
            ]
          : []
      )
    )
  );

  return {
    courseCode: course.code,
    students: evidence.students,
    hidden: evidence.hidden,
    concepts: evidence.stats.map((s) => ({
      id: s.conceptId,
      name: s.conceptName,
      weak: s.weak,
      students: s.groupSize,
      percentWeak: s.percentWeak,
    })),
    insights: evidence.insights.map((i) => ({
      conceptId: i.conceptId,
      title: i.title,
      detail: i.detail,
      affected: i.affected,
      answered: i.answered,
      accepted: i.status === "ACCEPTED",
      excerpts: i._count.evidence,
    })),
    work,
    gaps,
    rosterNames: roster.map((user) => user.name ?? "").filter(Boolean),
  };
}

/** Where the evidence behind an answer can be inspected. */
export function answerHref(courseId: string, link: NonNullable<CourseAnswer["link"]>): string {
  if (link.view === "coverage") return `/instructor/courses/${courseId}/assistant`;
  if (link.view === "students") return `/instructor/students?course=${courseId}`;
  if (link.view === "work") {
    const basedOn = link.workKind === "assignment" ? `assignment:${link.workId}` : link.workId;
    return `/instructor/insights?course=${courseId}&assessment=${encodeURIComponent(basedOn)}`;
  }
  return `/instructor/insights?course=${courseId}`;
}

/**
 * FR-060: answers one question in the instructor's conversation about the
 * course and saves both. The question and its answer are written together, so
 * the conversation never holds a question without its answer.
 */
export async function askCourse(
  courseId: string,
  instructorId: string,
  question: string
): Promise<Result> {
  if (!(await teachesCourse(instructorId, courseId))) {
    return { ok: false, error: "Course not found." };
  }
  const cleaned = cleanQuestion(question);
  if (!cleaned.ok) return cleaned;

  const [facts, previous] = await Promise.all([
    courseFacts(courseId),
    db.courseChatMessage.findFirst({
      where: { courseId, userId: instructorId, author: "SCHOLA" },
      orderBy: { seq: "desc" },
      select: { conceptId: true },
    }),
  ]);
  let answer: CourseAnswer;
  try {
    answer = await getAi().answerCourseQuestion({
      question: cleaned.text,
      facts,
      topicConceptId: previous?.conceptId ?? null,
    });
  } catch {
    return { ok: false, error: "Schola could not answer just now. Nothing was saved; ask again." };
  }
  const own = { courseId, userId: instructorId };
  await db.$transaction([
    db.courseChatMessage.create({ data: { ...own, author: "INSTRUCTOR", text: cleaned.text } }),
    db.courseChatMessage.create({
      data: {
        ...own,
        author: "SCHOLA",
        headline: answer.headline,
        text: answer.text,
        linkLabel: answer.link?.label ?? null,
        linkHref: answer.link ? answerHref(courseId, answer.link) : null,
        // An answer without a concept keeps the topic of the conversation.
        conceptId: answer.conceptId ?? previous?.conceptId ?? null,
      },
    }),
  ]);
  return { ok: true, message: "Schola answered below." };
}

/** Removes the instructor's own conversation about this course; nobody else's. */
export async function clearCourseChat(courseId: string, instructorId: string): Promise<Result> {
  const { count } = await db.courseChatMessage.deleteMany({
    where: { courseId, userId: instructorId },
  });
  return count > 0
    ? { ok: true, message: "Conversation cleared." }
    : { ok: false, error: "There is no conversation to clear." };
}
