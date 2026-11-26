import { db } from "@/lib/db";
import { displayTitle, materialHref } from "@/lib/materials";
import { NAV } from "@/lib/navigation";
import { ROLE_HOME, type Role } from "@/lib/roles";

export const SEARCH_LIMIT = 10;

type Match = { title: string; detail: string; href: string };
type Group = { label: string; matches: Match[] };

export async function searchSchola(user: { id: string; role: Role }, query: string): Promise<Group[]> {
  const term = query.trim().slice(0, 120);
  if (!term) return [];

  const home = ROLE_HOME[user.role];
  const student = user.role === "STUDENT";
  const section = { enrollments: { some: { userId: user.id } } };
  const course = student ? { sections: { some: section } } : { instructors: { some: { userId: user.id } } };
  // Prisma contains uses LIKE. Treat punctuation typed into search as literal text.
  const match = { contains: term.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
  const courseLabel = { select: { code: true } };
  const pages = NAV[user.role].flatMap((item) =>
    item.href && item.label.toLowerCase().includes(term.toLowerCase())
      ? [{ title: item.label, detail: "Page", href: item.href }]
      : []
  );

  const [courses, assignments, assessments, concepts, materials] = await Promise.all([
    db.course.findMany({
      where: { ...course, OR: [{ code: match }, { title: match }] },
      select: { id: true, title: true, code: true }, orderBy: { code: "asc" }, take: SEARCH_LIMIT,
    }),
    db.assignment.findMany({
      where: { course, title: match, ...(student && { section, status: "PUBLISHED", dueAt: { not: null } }) },
      select: { id: true, title: true, course: courseLabel },
      orderBy: [{ title: "asc" }, { id: "asc" }], take: SEARCH_LIMIT,
    }),
    db.assessment.findMany({
      where: { course, title: match, ...(student && { section, OR: [
        { scheduledAt: { gt: new Date() } },
        { releasedAt: { not: null }, questions: { some: { scores: { some: { studentId: user.id } } } } },
      ] }) },
      select: { id: true, title: true, courseId: true, course: courseLabel, releasedAt: true,
        questions: { where: { scores: { some: { studentId: user.id } } }, take: 1, select: { id: true } } },
      orderBy: [{ scheduledAt: "desc" }, { id: "asc" }], take: SEARCH_LIMIT,
    }),
    db.concept.findMany({
      where: { course, name: match, ...(student && { status: "PUBLISHED" }) },
      select: { id: true, name: true, courseId: true, course: courseLabel },
      orderBy: [{ name: "asc" }, { id: "asc" }], take: SEARCH_LIMIT,
    }),
    db.material.findMany({
      where: { course, OR: [{ fileName: match }, { module: match }] },
      select: { id: true, fileName: true, course: courseLabel },
      orderBy: [{ fileName: "asc" }, { id: "asc" }], take: SEARCH_LIMIT,
    }),
  ]);
  return [
    { label: "Pages", matches: pages },
    { label: "Courses", matches: courses.map(c => ({ title: c.title, detail: c.code, href: `${home}/courses/${c.id}` })) },
    { label: "Assignments", matches: assignments.map(a => ({
      title: a.title, detail: a.course.code,
      href: student ? `/student/assignments?open=${a.id}` : `/instructor/assignments/${a.id}`,
    })) },
    { label: "Assessments", matches: assessments.map(a => ({
      title: a.title, detail: a.course.code,
      href: student
        ? (a.releasedAt && a.questions.length ? `/student/assessments/${a.id}` : `/student/courses/${a.courseId}#upcoming-${a.id}`)
        : `/instructor/courses/${a.courseId}/assessments/${a.id}`,
    })) },
    { label: "Concepts", matches: concepts.map(c => ({
      title: c.name, detail: c.course.code,
      href: `${home}/courses/${c.courseId}${student ? "" : "/materials"}#concept-${c.id}`,
    })) },
    { label: "Materials", matches: materials.map(m => ({
      title: displayTitle(m.fileName), detail: m.course.code, href: materialHref(m.id),
    })) },
  ].filter(group => group.matches.length > 0);
}
