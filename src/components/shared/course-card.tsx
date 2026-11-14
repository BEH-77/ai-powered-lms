import { Card, LinkButton, Meter } from "@/components/shared/ui";
import type { StudentCourse } from "@/server/student-courses";

/** "My courses" card on the student pages (WF-02). */
export function StudentCourseCard({ course }: { course: StudentCourse }) {
  const { weak, okay, strong, unrated } = course.counts;
  const rated = weak + okay + strong;
  return (
    <Card className="flex flex-col">
      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {course.courseCode} · {course.sectionName}
      </p>
      <h3 className="mt-1 text-lg font-bold">{course.courseTitle}</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        {rated === 0
          ? "No concepts rated yet"
          : `${weak} weak • ${okay} okay • ${strong} strong`}
        {rated > 0 && unrated > 0 ? ` • ${unrated} not rated` : ""}
      </p>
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
