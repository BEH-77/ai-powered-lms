import Link from "next/link";
import { Card, LinkButton, Meter } from "@/components/shared/ui";
import type { StudentCourse } from "@/server/student-courses";

function standing(course: StudentCourse): string {
  const { weak, okay, strong, unrated } = course.counts;
  const rated = weak + okay + strong;
  return (
    (rated === 0 ? "No concepts rated yet" : `${weak} weak • ${okay} okay • ${strong} strong`) +
    (rated > 0 && unrated > 0 ? ` • ${unrated} not rated` : "")
  );
}

/**
 * The student's courses as one ledger (design v3, student home): course and
 * section, the Strong / Okay / Weak count with average mastery, and a way in.
 * Each line is one link.
 */
export function CourseLedger({ courses }: { courses: StudentCourse[] }) {
  return (
    <ul className="motion-stagger">
      {courses.map((course) => (
        <li key={course.sectionId} className="border-b last:border-b-0">
          <Link
            href={`/student/courses/${course.courseId}`}
            className="group grid items-center gap-x-8 gap-y-3 rounded-md px-3 py-4 outline-none transition-colors hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-primary/30 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]"
          >
            <span className="min-w-0">
              <span className="num block text-xs text-muted-foreground">
                {course.courseCode} · {course.sectionName}
              </span>
              <span className="mt-0.5 block font-heading text-lg leading-snug">{course.courseTitle}</span>
            </span>
            <span className="min-w-0">
              <span className="num block text-sm text-muted-foreground">{standing(course)}</span>
              <Meter
                className="mt-2"
                value={course.averageMastery}
                label={`Average mastery in ${course.courseTitle}`}
              />
            </span>
            <span className="text-sm font-semibold text-primary">
              Open course{" "}
              <span aria-hidden className="inline-block transition-transform duration-(--motion-dur-quick) ease-enter group-hover:translate-x-0.5">
                →
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "My courses" card on the student pages (WF-02). */
export function StudentCourseCard({ course }: { course: StudentCourse }) {
  return (
    <Card className="flex flex-col">
      <p className="num text-xs text-muted-foreground">
        {course.courseCode} · {course.sectionName}
      </p>
      <h3 className="mt-1 font-heading text-lg">{course.courseTitle}</h3>
      <p className="num mt-2 text-sm text-muted-foreground">{standing(course)}</p>
      <Meter
        className="mt-3"
        value={course.averageMastery}
        label={`Average mastery in ${course.courseTitle}`}
      />
      <div className="mt-5">
        <LinkButton href={`/student/courses/${course.courseId}`} variant="outline">
          Open course
        </LinkButton>
      </div>
    </Card>
  );
}
